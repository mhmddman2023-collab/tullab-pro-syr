import dotenv from "dotenv";
dotenv.config();

import express, { Request, Response, NextFunction } from "express";
import rateLimit from "express-rate-limit";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { z } from "zod";
import { GoogleGenAI } from "@google/genai";
import { createClient, User } from "@supabase/supabase-js";
import { createServer as createViteServer } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

// Normalize Supabase project URL to origin so trailing paths like /rest/v1/ never break /auth/v1/* calls.
// Returns "" for missing, placeholder, or non-HTTP(S) values so createClient can never crash server startup.
function normalizeSupabaseUrl(raw: string | undefined): string {
  let cleaned = (raw || "").trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (!cleaned) return "";
  try {
    const parsed = new URL(cleaned);
    if ((parsed.protocol !== "https:" && parsed.protocol !== "http:") || !parsed.hostname) {
      return "";
    }
    if (!parsed.origin || parsed.origin === "null") {
      return "";
    }
    return parsed.origin;
  } catch {
    return "";
  }
}

function createSafeSupabaseClient(url: string, key: string) {
  if (!url || !key) return null;
  try {
    return createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  } catch (err) {
    console.warn(
      "[supabase] failed to initialize client:",
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}

// Server-side Supabase configuration (never exposed to browser)
const rawServerSupabaseUrl = normalizeSupabaseUrl(process.env.SUPABASE_URL);
const rawClientSupabaseUrl = normalizeSupabaseUrl(process.env.VITE_SUPABASE_URL);
if (rawServerSupabaseUrl && rawClientSupabaseUrl && rawServerSupabaseUrl !== rawClientSupabaseUrl) {
  console.warn("[supabase] SUPABASE_URL and VITE_SUPABASE_URL origins differ; using SUPABASE_URL.");
}
if ((process.env.SUPABASE_URL || "").trim() && !rawServerSupabaseUrl) {
  console.warn("[supabase] SUPABASE_URL is not a valid HTTP/HTTPS URL; ignoring it.");
}
if ((process.env.VITE_SUPABASE_URL || "").trim() && !rawClientSupabaseUrl) {
  console.warn("[supabase] VITE_SUPABASE_URL is not a valid HTTP/HTTPS URL; ignoring it.");
}
const supabaseUrl = rawServerSupabaseUrl || rawClientSupabaseUrl;
const supabaseAnonKey = (process.env.VITE_SUPABASE_ANON_KEY || "").trim();
const supabaseServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

const supabaseAdmin = createSafeSupabaseClient(supabaseUrl, supabaseServiceKey);
const supabaseAuthVerifier = createSafeSupabaseClient(
  supabaseUrl,
  supabaseServiceKey || supabaseAnonKey
);

// Shared Gemini AI client (strictly server-side)
const geminiApiKey = process.env.GEMINI_API_KEY || "";
const ai = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    })
  : null;

interface AuthenticatedRequest extends Request {
  authUser?: User;
}

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");

// Basic security headers (no X-Frame-Options to remain iframe-compatible in AI Studio)
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

app.use(express.json({ limit: "22mb" }));

// Rate limiters
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "تم تجاوز الحد المسموح من الطلبات. يرجى الانتظار قليلاً والمحاولة مجدداً." },
});

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "يرجى الانتظار دقيقة قبل إرسال طلب دراسة جديد." },
});

app.use("/api", apiLimiter);

// Per-user active AI request guard to prevent duplicate/concurrent spam
const activeAiRequests = new Set<string>();
const MAX_PDF_BYTES = 11 * 1024 * 1024; // 11 MB
const MAX_IMAGE_BYTES = 12 * 1024 * 1024; // Optimized images are well below 12 MB
const MAX_RAW_TEXT_LENGTH = 150_000;
const CHUNK_THRESHOLD_CHARS = 24_000;
const CHUNK_TARGET_CHARS = 20_000;
const CHUNK_OVERLAP_CHARS = 400;
const MAX_CHUNKS = 8;
const AI_TIMEOUT_MS = 90_000;

const TEXT_SUMMARY_MODEL = "gemini-3.5-flash-lite";
const FAST_MULTIMODAL_MODEL = "gemini-3.5-flash-lite";

function msg(lang: "ar" | "en", ar: string, en: string): string {
  return lang === "en" ? en : ar;
}

function getReqLang(body: unknown): "ar" | "en" {
  if (body && typeof body === "object" && (body as { outputLanguage?: string }).outputLanguage === "en") {
    return "en";
  }
  return "ar";
}

function estimateBase64Bytes(base64: string): number {
  const clean = base64.includes(",") ? base64.split(",")[1] : base64;
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

function verifyFileMagicBytes(base64: string, mimeType: string): boolean {
  try {
    const clean = base64.includes(",") ? base64.split(",")[1] : base64;
    const head = Buffer.from(clean.slice(0, 32), "base64");
    if (head.length < 4) return false;
    if (mimeType === "application/pdf") {
      return head.slice(0, 5).toString("ascii") === "%PDF-";
    }
    if (mimeType === "image/jpeg") {
      return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    }
    if (mimeType === "image/png") {
      return head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
    }
    if (mimeType === "image/webp") {
      return (
        head.length >= 12 &&
        head.slice(0, 4).toString("ascii") === "RIFF" &&
        head.slice(8, 12).toString("ascii") === "WEBP"
      );
    }
    return false;
  } catch {
    return false;
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const err = new Error("REQUEST_TIMEOUT");
      reject(err);
    }, ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function buildContentBlocks(params: {
  promptText: string;
  fileDataBase64?: string;
  fileMimeType?: string;
}): Array<
  | { type: "text"; text: string }
  | { type: "image"; mime_type: string; data: string }
  | { type: "document"; mime_type: string; data: string }
> {
  const blocks: Array<
    | { type: "text"; text: string }
    | { type: "image"; mime_type: string; data: string }
    | { type: "document"; mime_type: string; data: string }
  > = [];

  if (params.fileDataBase64 && params.fileMimeType) {
    const cleanBase64 = params.fileDataBase64.includes(",")
      ? params.fileDataBase64.split(",")[1]
      : params.fileDataBase64;
    if (params.fileMimeType === "application/pdf") {
      blocks.push({
        type: "document",
        mime_type: "application/pdf",
        data: cleanBase64,
      });
    } else {
      blocks.push({
        type: "image",
        mime_type: params.fileMimeType,
        data: cleanBase64,
      });
    }
  }

  blocks.push({ type: "text", text: params.promptText });
  return blocks;
}

function validateAttachment(
  fileDataBase64: string | undefined,
  fileMimeType: string | undefined,
  lang: "ar" | "en"
): string | null {
  if (!fileDataBase64 && !fileMimeType) return null;
  if (!fileDataBase64 || !fileMimeType) {
    return msg(lang, "بيانات الملف المرفق غير مكتملة.", "Attachment data is incomplete.");
  }
  if (!ALLOWED_MIME_TYPES.has(fileMimeType)) {
    return msg(
      lang,
      "صيغة الملف غير مدعومة. الصيغ المقبولة: PDF, JPG, JPEG, PNG, WEBP.",
      "Unsupported file format. Accepted: PDF, JPG, JPEG, PNG, WEBP."
    );
  }
  const bytes = estimateBase64Bytes(fileDataBase64);
  if (fileMimeType === "application/pdf" && bytes > MAX_PDF_BYTES) {
    return msg(
      lang,
      "حجم ملف PDF يتجاوز الحد الأقصى المسموح (11 ميغابايت).",
      "PDF file exceeds the maximum allowed size (11 MB)."
    );
  }
  if (fileMimeType !== "application/pdf" && bytes > MAX_IMAGE_BYTES) {
    return msg(
      lang,
      "حجم الصورة بعد التحسين لا يزال كبيراً جداً. يرجى اختيار صورة أصغر.",
      "The optimized image is still too large. Please choose a smaller image."
    );
  }
  if (!verifyFileMagicBytes(fileDataBase64, fileMimeType)) {
    return msg(
      lang,
      "تعذر التحقق من سلامة الملف المرفق. يرجى اختيار ملف صالح.",
      "Could not verify the uploaded file format. Please choose a valid file."
    );
  }
  return null;
}

function extractInteractionText(interaction: {
  output_text?: string;
  steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
}): string {
  const direct = interaction.output_text?.trim();
  if (direct) return direct;
  if (Array.isArray(interaction.steps)) {
    const collected: string[] = [];
    for (const step of interaction.steps) {
      if (step?.type === "model_output" && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block?.type === "text" && typeof block.text === "string" && block.text.trim()) {
            collected.push(block.text);
          }
        }
      }
    }
    const joined = collected.join("").trim();
    if (joined) return joined;
  }
  return "";
}

function parseJsonSafely<T>(rawText: string): T {
  let cleaned = rawText.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    }
    throw new SyntaxError("INVALID_AI_JSON");
  }
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean);
}

function normalizeSummaryResult(
  raw: Record<string, unknown>,
  fallbackTitle: string,
  fallbackSubject: string
): {
  lecture_title: string;
  subject_info: string;
  executive_summary: string;
  key_ideas: string[];
  sections: Array<{ heading: string; summary: string }>;
  difficult_concepts: Array<{ concept: string; explanation: string }>;
  glossary: Array<{ term: string; definition: string }>;
  study_tips: string[];
  practice_questions: Array<{ question: string; answer: string }>;
} {
  const lecture_title =
    typeof raw.lecture_title === "string" && raw.lecture_title.trim()
      ? raw.lecture_title.trim()
      : fallbackTitle;
  const subject_info =
    typeof raw.subject_info === "string" && raw.subject_info.trim()
      ? raw.subject_info.trim()
      : fallbackSubject;
  const executive_summary =
    typeof raw.executive_summary === "string" ? raw.executive_summary.trim() : "";
  const key_ideas = toStringArray(raw.key_ideas);
  const study_tips = toStringArray(raw.study_tips);

  const sections = Array.isArray(raw.sections)
    ? raw.sections
        .map((s) => {
          const obj = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
          return {
            heading: typeof obj.heading === "string" ? obj.heading.trim() : "",
            summary: typeof obj.summary === "string" ? obj.summary.trim() : "",
          };
        })
        .filter((s) => s.heading || s.summary)
    : [];

  const difficult_concepts = Array.isArray(raw.difficult_concepts)
    ? raw.difficult_concepts
        .map((c) => {
          const obj = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
          return {
            concept: typeof obj.concept === "string" ? obj.concept.trim() : "",
            explanation: typeof obj.explanation === "string" ? obj.explanation.trim() : "",
          };
        })
        .filter((c) => c.concept || c.explanation)
    : [];

  const glossary = Array.isArray(raw.glossary)
    ? raw.glossary
        .map((g) => {
          const obj = (g && typeof g === "object" ? g : {}) as Record<string, unknown>;
          return {
            term: typeof obj.term === "string" ? obj.term.trim() : "",
            definition: typeof obj.definition === "string" ? obj.definition.trim() : "",
          };
        })
        .filter((g) => g.term || g.definition)
    : [];

  const practice_questions = Array.isArray(raw.practice_questions)
    ? raw.practice_questions
        .map((q) => {
          const obj = (q && typeof q === "object" ? q : {}) as Record<string, unknown>;
          return {
            question: typeof obj.question === "string" ? obj.question.trim() : "",
            answer: typeof obj.answer === "string" ? obj.answer.trim() : "",
          };
        })
        .filter((q) => q.question && q.answer)
    : [];

  return {
    lecture_title,
    subject_info,
    executive_summary,
    key_ideas,
    sections,
    difficult_concepts,
    glossary,
    study_tips,
    practice_questions,
  };
}

function splitTextIntoChunks(
  text: string,
  targetSize = CHUNK_TARGET_CHARS,
  overlap = CHUNK_OVERLAP_CHARS,
  maxChunks = MAX_CHUNKS
): string[] {
  const clean = text.trim();
  if (clean.length <= CHUNK_THRESHOLD_CHARS) return [clean];

  const chunks: string[] = [];
  let cursor = 0;

  while (cursor < clean.length && chunks.length < maxChunks) {
    let end = Math.min(clean.length, cursor + targetSize);
    if (end < clean.length) {
      // Prefer paragraph break, then newline, then sentence boundary
      const paraBreak = clean.lastIndexOf("\n\n", end);
      const lineBreak = clean.lastIndexOf("\n", end);
      const sentenceBreak = Math.max(
        clean.lastIndexOf(". ", end),
        clean.lastIndexOf("؟ ", end),
        clean.lastIndexOf("! ", end),
        clean.lastIndexOf("؛ ", end)
      );
      const minAcceptable = cursor + Math.floor(targetSize * 0.55);
      if (paraBreak >= minAcceptable) {
        end = paraBreak + 2;
      } else if (lineBreak >= minAcceptable) {
        end = lineBreak + 1;
      } else if (sentenceBreak >= minAcceptable) {
        end = sentenceBreak + 2;
      }
    }
    const piece = clean.slice(cursor, end).trim();
    if (piece) chunks.push(piece);
    if (end >= clean.length) break;
    cursor = Math.max(end - overlap, cursor + 1);
  }

  return chunks;
}

function isTransientAiError(err: unknown): boolean {
  const status =
    err && typeof err === "object" && "status" in err
      ? Number((err as { status?: unknown }).status)
      : 0;
  const errMsg = err instanceof Error ? err.message : String(err);
  if (status === 500 || status === 502 || status === 503 || status === 504) return true;
  if (
    errMsg.includes("ECONNRESET") ||
    errMsg.includes("ETIMEDOUT") ||
    errMsg.includes("fetch failed") ||
    errMsg.includes("UNAVAILABLE") ||
    errMsg.includes("INTERNAL")
  ) {
    return true;
  }
  return false;
}

async function callAiWithRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await withTimeout(fn(), AI_TIMEOUT_MS);
    } catch (err) {
      lastErr = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      if (attempt < maxRetries && errMsg !== "REQUEST_TIMEOUT" && isTransientAiError(err)) {
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

const SUMMARY_JSON_CONTRACT = `Return ONLY a single valid JSON object (no markdown fences, no commentary) with these exact keys:
{
  "lecture_title": "string",
  "subject_info": "string",
  "executive_summary": "string (1-2 clear academic paragraphs)",
  "key_ideas": ["string (5-8 core takeaways)"],
  "sections": [{"heading": "string", "summary": "string"}],
  "difficult_concepts": [{"concept": "string", "explanation": "string"}],
  "glossary": [{"term": "string", "definition": "string"}],
  "study_tips": ["string (practical exam study tips)"],
  "practice_questions": [{"question": "string", "answer": "string"}]
}`;

function handleAiError(err: unknown, res: Response, lang: "ar" | "en", label: string): void {
  const errMsg = err instanceof Error ? err.message : String(err);
  const status =
    err && typeof err === "object" && "status" in err
      ? Number((err as { status?: unknown }).status)
      : undefined;
  console.error(`[${label}] error (status=${status ?? "n/a"}):`, errMsg.slice(0, 300));

  if (errMsg === "REQUEST_TIMEOUT" || status === 504) {
    res.status(504).json({
      error: msg(
        lang,
        "استغرق التحليل وقتاً أطول من المعتاد. يرجى المحاولة مرة أخرى أو تقسيم المحاضرة إلى أجزاء أصغر.",
        "The request took too long to complete. Please try again or split the lecture into smaller parts."
      ),
    });
    return;
  }

  if (
    status === 401 ||
    status === 403 ||
    errMsg.includes("API_KEY_INVALID") ||
    errMsg.includes("PERMISSION_DENIED") ||
    errMsg.includes("API key not valid")
  ) {
    res.status(503).json({
      error: msg(
        lang,
        "خدمة الذكاء الاصطناعي غير مهيأة بشكل صحيح حالياً. يرجى التواصل مع إدارة التطبيق أو المحاولة لاحقاً.",
        "The AI service configuration needs attention right now. Please try again later."
      ),
    });
    return;
  }

  if (status === 429 || errMsg.includes("429") || errMsg.includes("RESOURCE_EXHAUSTED")) {
    res.status(429).json({
      error: msg(
        lang,
        "خدمة الذكاء الاصطناعي مزدحمة أو تجاوزت حد الاستخدام المؤقت. يرجى الانتظار قليلاً والمحاولة مجدداً.",
        "The AI service is temporarily busy or rate-limited. Please wait a moment and try again."
      ),
    });
    return;
  }

  if (status === 400 || errMsg.includes("INVALID_ARGUMENT")) {
    res.status(400).json({
      error: msg(
        lang,
        "تعذر قراءة محتوى الملف أو النص المرسل. تأكد أن ملف PDF غير محمي بكلمة مرور وأن الصورة واضحة وغير تالفة، ثم أعد المحاولة.",
        "Could not read the uploaded file or text. Ensure the PDF is not password-protected and the image is clear, then try again."
      ),
    });
    return;
  }

  if (err instanceof SyntaxError || errMsg === "INVALID_AI_JSON") {
    res.status(502).json({
      error: msg(
        lang,
        "عاد رد الذكاء الاصطناعي بصيغة غير مكتملة. يرجى المحاولة مرة أخرى.",
        "The AI returned an incomplete formatted response. Please try again."
      ),
    });
    return;
  }

  res.status(502).json({
    error: msg(
      lang,
      "حدث خطأ أثناء معالجة المحاضرة عبر الذكاء الاصطناعي. يرجى المحاولة بعد قليل.",
      "An error occurred while processing the lecture. Please try again shortly."
    ),
  });
}

// Auth middleware: strictly requires a valid Supabase JWT with confirmed email
async function requireVerifiedMember(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const lang = getReqLang(req.body);
  if (!supabaseAuthVerifier) {
    res.status(503).json({
      error: msg(
        lang,
        "خدمة التحقق من الحساب غير مهيأة حالياً. يرجى المحاولة لاحقاً.",
        "Account verification service is not configured yet. Please try again later."
      ),
    });
    return;
  }

  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  if (!token) {
    res.status(401).json({
      error: msg(lang, "يرجى تسجيل الدخول للوصول إلى هذه الخدمة.", "Please sign in to access this feature."),
    });
    return;
  }

  try {
    const { data, error } = await supabaseAuthVerifier.auth.getUser(token);
    if (error || !data?.user) {
      const errMsg = error?.message || "NO_USER";
      const errCode = (error as { code?: string } | null)?.code || "";
      const errStatus = (error as { status?: number } | null)?.status;
      console.warn(
        `[auth] getUser rejected (status=${errStatus ?? "n/a"}, code=${errCode || "n/a"}): ${errMsg.slice(0, 120)}`
      );

      // Distinguish backend misconfiguration / upstream PostgREST / network failures from real expired user sessions
      const lower = errMsg.toLowerCase();
      if (
        errCode.startsWith("PGRST") ||
        lower.includes("invalid api key") ||
        lower.includes("invalid path") ||
        lower.includes("fetch failed") ||
        (typeof errStatus === "number" && errStatus >= 500)
      ) {
        res.status(503).json({
          error: msg(
            lang,
            "تعذر الاتصال بخدمة التحقق من الحساب حالياً. يرجى المحاولة بعد قليل.",
            "Could not reach the account verification service right now. Please try again shortly."
          ),
        });
        return;
      }

      res.status(401).json({
        error: msg(
          lang,
          "انتهت صلاحية الجلسة. يرجى تسجيل الدخول مجدداً.",
          "Your session expired. Please sign in again."
        ),
      });
      return;
    }

    if (!data.user.email_confirmed_at) {
      res.status(403).json({
        error: msg(
          lang,
          "يرجى تأكيد بريدك الإلكتروني أولاً للاستفادة من هذه الخدمة.",
          "Please verify your email address first to use this feature."
        ),
      });
      return;
    }

    req.authUser = data.user;
    next();
  } catch (err) {
    console.error("[auth] verification error:", err instanceof Error ? err.message : String(err));
    res.status(503).json({
      error: msg(
        lang,
        "تعذر التحقق من الجلسة حالياً بسبب مشكلة اتصال. يرجى المحاولة مجدداً.",
        "Could not verify your session due to a connection issue. Please try again."
      ),
    });
  }
}

// Validation schemas
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const SummarySchema = z.object({
  title: z.string().trim().min(2).max(160),
  language: z.enum(["ar", "en", "fr", "mixed"]).default("ar"),
  rawText: z.string().max(MAX_RAW_TEXT_LENGTH).optional().default(""),
  instructions: z.string().max(2000).optional().default(""),
  fileDataBase64: z.string().max(18_000_000).optional(),
  fileMimeType: z.string().optional(),
  universityName: z.string().max(160).optional(),
  facultyName: z.string().max(160).optional(),
  subjectName: z.string().max(160).optional(),
  outputLanguage: z.enum(["ar", "en"]).default("ar"),
});

const QuizGenerateSchema = z.object({
  title: z.string().trim().min(2).max(160),
  language: z.enum(["ar", "en", "fr", "mixed"]).default("ar"),
  rawText: z.string().max(MAX_RAW_TEXT_LENGTH).optional().default(""),
  summaryText: z.string().max(MAX_RAW_TEXT_LENGTH).optional().default(""),
  fileDataBase64: z.string().max(18_000_000).optional(),
  fileMimeType: z.string().optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  quizQuestionCount: z.number().int().min(3).max(15).default(5),
  optionsCount: z.number().int().min(4).max(6).default(4),
  outputLanguage: z.enum(["ar", "en"]).default("ar"),
});

const StudyAnalyzeSchema = z.object({
  title: z.string().trim().min(2).max(160),
  language: z.enum(["ar", "en", "fr", "mixed"]).default("ar"),
  rawText: z.string().max(MAX_RAW_TEXT_LENGTH).optional().default(""),
  fileDataBase64: z.string().max(18_000_000).optional(),
  fileMimeType: z.string().optional(),
  universityName: z.string().max(160).optional(),
  facultyName: z.string().max(160).optional(),
  subjectName: z.string().max(160).optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  quizQuestionCount: z.number().int().min(3).max(15).default(5),
  optionsCount: z.number().int().min(4).max(6).default(4),
  outputLanguage: z.enum(["ar", "en"]).default("ar"),
});

const SUMMARY_PROPERTIES = {
  lecture_title: { type: "string" },
  subject_info: { type: "string" },
  executive_summary: { type: "string" },
  key_ideas: { type: "array", items: { type: "string" } },
  sections: {
    type: "array",
    items: {
      type: "object",
      properties: {
        heading: { type: "string" },
        summary: { type: "string" },
      },
      required: ["heading", "summary"],
    },
  },
  difficult_concepts: {
    type: "array",
    items: {
      type: "object",
      properties: {
        concept: { type: "string" },
        explanation: { type: "string" },
      },
      required: ["concept", "explanation"],
    },
  },
  glossary: {
    type: "array",
    items: {
      type: "object",
      properties: {
        term: { type: "string" },
        definition: { type: "string" },
      },
      required: ["term", "definition"],
    },
  },
  study_tips: { type: "array", items: { type: "string" } },
  practice_questions: {
    type: "array",
    items: {
      type: "object",
      properties: {
        question: { type: "string" },
        answer: { type: "string" },
      },
      required: ["question", "answer"],
    },
  },
};

const QUIZ_QUESTION_SCHEMA = {
  type: "array",
  items: {
    type: "object",
    properties: {
      question_text: { type: "string" },
      options: { type: "array", items: { type: "string" } },
      correct_option_index: { type: "integer" },
      explanation: { type: "string" },
    },
    required: ["question_text", "options", "correct_option_index", "explanation"],
  },
};

// Public service readiness endpoint (no secrets exposed)
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    aiReady: Boolean(ai),
    dbConfigured: Boolean(supabaseUrl && supabaseAnonKey),
    serverAdminReady: Boolean(supabaseAdmin),
    limits: {
      maxPdfBytes: MAX_PDF_BYTES,
      maxImageRawBytes: 20 * 1024 * 1024,
      maxQuizQuestions: 15,
      maxOptionsPerQuestion: 6,
    },
  });
});

// 1. Dedicated AI Lecture Summarization Endpoint
app.post(
  "/api/study/summarize",
  aiLimiter,
  requireVerifiedMember,
  async (req: AuthenticatedRequest, res: Response) => {
    const lang = getReqLang(req.body);
    if (!ai) {
      res.status(503).json({
        error: msg(
          lang,
          "خدمة مساعد الدراسة الذكي غير مهيأة حالياً. يرجى المحاولة لاحقاً.",
          "AI Study Assistant is not configured right now. Please try again later."
        ),
      });
      return;
    }

    const parsed = SummarySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: msg(
          lang,
          "يرجى التحقق من البيانات المدخلة (عنوان المحاضرة، طول النص حتى 150,000 حرف، وحجم الملف المرفق).",
          "Please check your input fields (title, text length up to 150,000 chars, and attachment size)."
        ),
      });
      return;
    }

    const {
      title,
      language,
      rawText,
      instructions,
      fileDataBase64,
      fileMimeType,
      universityName,
      facultyName,
      subjectName,
      outputLanguage,
    } = parsed.data;

    const cleanText = rawText.trim();
    const cleanInstructions = instructions.trim();
    const hasText = cleanText.length >= 20;
    const hasFile = Boolean(fileDataBase64 && fileMimeType);
    if (!hasText && !hasFile) {
      res.status(400).json({
        error: msg(
          outputLanguage,
          "يرجى إدخال نص المحاضرة (20 حرفاً على الأقل) أو إرفاق ملف PDF أو نصي أو صورة واضحة.",
          "Please enter at least 20 characters of lecture text or attach a PDF, text document, or image."
        ),
      });
      return;
    }

    const fileErr = validateAttachment(fileDataBase64, fileMimeType, outputLanguage);
    if (fileErr) {
      res.status(400).json({ error: fileErr });
      return;
    }

    const userId = req.authUser!.id;
    if (activeAiRequests.has(userId)) {
      res.status(429).json({
        error: msg(
          outputLanguage,
          "لديك طلب تحليل قيد التنفيذ حالياً. يرجى انتظار انتهائه.",
          "You already have a request in progress. Please wait for it to finish."
        ),
      });
      return;
    }

    activeAiRequests.add(userId);
    const targetLangLabel =
      outputLanguage === "en" ? "English" : "Arabic (العربية الفصحى الواضحة)";
    const contextLine = [
      universityName ? `University: ${universityName}` : "",
      facultyName ? `Faculty: ${facultyName}` : "",
      subjectName ? `Subject: ${subjectName}` : "",
      `Lecture source language: ${language}`,
    ]
      .filter(Boolean)
      .join(" | ");

    const instructionsBlock = cleanInstructions
      ? `\nStudent Focus Instructions (follow carefully while staying grounded in the lecture):\n${cleanInstructions}\n`
      : "";

    const systemInstruction = `You are a distinguished university academic tutor helping Syrian university students master their lectures.
Write the entire response in ${targetLangLabel} (you may keep original technical terms in parentheses when helpful).
Base EVERY statement strictly on the provided lecture material. Do NOT fabricate facts, dates, citations, or missing information. If a detail is absent from the source, omit it or state clearly that it was not mentioned in the provided material.
Respond ONLY with valid JSON matching the requested format.`;

    const fallbackSubject = [universityName, facultyName, subjectName].filter(Boolean).join(" — ");

    try {
      const chunks = !hasFile && hasText ? splitTextIntoChunks(cleanText) : [cleanText];
      let wasChunked = false;
      let synthesisMaterial = cleanText;

      // Long text lectures: extract detailed structured notes per chunk so nothing important is lost
      if (!hasFile && chunks.length > 1) {
        wasChunked = true;
        const chunkNotes: string[] = [];

        for (let i = 0; i < chunks.length; i += 2) {
          const batch = chunks.slice(i, i + 2);
          const batchResults = await Promise.all(
            batch.map(async (chunk, offset) => {
              const partNum = i + offset + 1;
              const extractInteraction = await callAiWithRetry(() =>
                ai.interactions.create({
                  model: FAST_MULTIMODAL_MODEL,
                  input: [
                    {
                      type: "text",
                      text: `Part ${partNum} of ${chunks.length} of lecture "${title}".
Extract ALL key ideas, headings, definitions, technical terms, formulas, examples, and facts from this part accurately without omitting important details. Write concise bullet notes in ${targetLangLabel}.

Lecture Part ${partNum}:
${chunk}`,
                    },
                  ],
                  system_instruction:
                    "You are an academic note-taker. Extract faithful, complete notes strictly from the provided text without inventing facts.",
                  store: false,
                })
              );
              return `--- Part ${partNum}/${chunks.length} Notes ---\n${extractInteractionText(extractInteraction)}`;
            })
          );
          chunkNotes.push(...batchResults);
        }

        synthesisMaterial = chunkNotes.join("\n\n");
      }

      const sourceDescription = hasFile
        ? hasText
          ? `Analyze the attached lecture document/image thoroughly AND combine it with the student-provided lecture text below:\n\n${cleanText}`
          : "Analyze the attached lecture document/image thoroughly and accurately."
        : wasChunked
          ? `Synthesize ALL of the following extracted part notes from a long lecture (Parts 1 to ${chunks.length}) into one cohesive, comprehensive academic summary without dropping key topics from any part:\n\n${synthesisMaterial}`
          : `Lecture Text:\n${synthesisMaterial}`;

      const promptText = `Lecture Title: ${title}
${contextLine ? `Context: ${contextLine}` : ""}${instructionsBlock}

Generate a comprehensive, well-structured academic summary covering all of the lecture material.
${SUMMARY_JSON_CONTRACT}

${sourceDescription}`;

      const contentBlocks = buildContentBlocks({
        promptText,
        fileDataBase64: hasFile ? fileDataBase64 : undefined,
        fileMimeType: hasFile ? fileMimeType : undefined,
      });

      const interaction = await callAiWithRetry(() =>
        ai.interactions.create({
          model: hasFile ? FAST_MULTIMODAL_MODEL : TEXT_SUMMARY_MODEL,
          input: contentBlocks,
          system_instruction: systemInstruction,
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
          },
        })
      );

      const rawOutput = extractInteractionText(interaction);
      if (!rawOutput) {
        res.status(502).json({
          error: msg(
            outputLanguage,
            "لم يرجع الذكاء الاصطناعي محتوى للملخص. يرجى التأكد من وضوح النص أو الملف والمحاولة مجدداً.",
            "The AI returned an empty summary. Please check that the text/file is clear and try again."
          ),
        });
        return;
      }

      const parsedJson = parseJsonSafely<Record<string, unknown>>(rawOutput);
      const result = normalizeSummaryResult(parsedJson, title, fallbackSubject);

      if (
        !result.executive_summary &&
        result.key_ideas.length === 0 &&
        result.sections.length === 0
      ) {
        res.status(502).json({
          error: msg(
            outputLanguage,
            "تعذر استخلاص ملخص مفيد من المحتوى المرفق. يرجى تجربة نص أطول أو صورة/ملف أوضح.",
            "Could not extract a meaningful summary from the provided material. Please try longer text or a clearer file."
          ),
        });
        return;
      }

      res.json({
        ok: true,
        result,
        meta: {
          wasChunked,
          chunksProcessed: chunks.length,
        },
      });
    } catch (err) {
      handleAiError(err, res, outputLanguage, "study/summarize");
    } finally {
      activeAiRequests.delete(userId);
    }
  }
);

// 2. Dedicated AI Quiz Generation Endpoint (from summary, text, PDF, or image; 4-6 options)
app.post(
  "/api/study/quiz",
  aiLimiter,
  requireVerifiedMember,
  async (req: AuthenticatedRequest, res: Response) => {
    const lang = getReqLang(req.body);
    if (!ai) {
      res.status(503).json({
        error: msg(
          lang,
          "خدمة إنشاء الاختبارات غير متاحة حالياً. يرجى المحاولة لاحقاً.",
          "Quiz generation service is not available right now. Please try again later."
        ),
      });
      return;
    }

    const parsed = QuizGenerateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: msg(
          lang,
          "يرجى التحقق من إعدادات الاختبار والمحتوى المدخل.",
          "Please check your quiz settings and provided material."
        ),
      });
      return;
    }

    const {
      title,
      language,
      rawText,
      summaryText,
      fileDataBase64,
      fileMimeType,
      difficulty,
      quizQuestionCount,
      optionsCount,
      outputLanguage,
    } = parsed.data;

    const combinedText = [summaryText.trim(), rawText.trim()].filter(Boolean).join("\n\n");
    const hasText = combinedText.length >= 20;
    const hasFile = Boolean(fileDataBase64 && fileMimeType);

    if (!hasText && !hasFile) {
      res.status(400).json({
        error: msg(
          outputLanguage,
          "يرجى اختيار ملخص أو إدخال نص (20 حرفاً على الأقل) أو إرفاق ملف لإنشاء الاختبار.",
          "Please select a summary, enter at least 20 characters of text, or attach a file."
        ),
      });
      return;
    }

    const fileErr = validateAttachment(fileDataBase64, fileMimeType, outputLanguage);
    if (fileErr) {
      res.status(400).json({ error: fileErr });
      return;
    }

    const userId = req.authUser!.id;
    if (activeAiRequests.has(userId)) {
      res.status(429).json({
        error: msg(
          outputLanguage,
          "لديك طلب قيد التنفيذ حالياً. يرجى انتظار انتهائه.",
          "You already have a request in progress. Please wait for it to finish."
        ),
      });
      return;
    }

    activeAiRequests.add(userId);
    const targetLangLabel =
      outputLanguage === "en" ? "English" : "Arabic (العربية الفصحى الواضحة)";

    const systemInstruction = `You are a university exam designer creating fair, accurate multiple-choice quizzes strictly grounded in the provided study material.
Write everything in ${targetLangLabel}.
Do NOT invent facts outside the provided material.
Ensure each question has exactly ${optionsCount} distinct, plausible options, exactly one unambiguous correct answer, a valid 0-based correct_option_index (between 0 and ${optionsCount - 1}), and a clear academic explanation.
Respond ONLY with valid JSON matching the requested schema.`;

    const promptText = `Quiz Title: ${title}
Source language: ${language}
Difficulty: ${difficulty}
Number of questions: ${quizQuestionCount}
Options per question: ${optionsCount}

Generate exactly ${quizQuestionCount} multiple-choice questions strictly based on the provided material.
Return ONLY valid JSON (no markdown fences) with this exact shape:
{
  "quiz_questions": [
    {
      "question_text": "string",
      "options": ["option1", "option2", ... (${optionsCount} distinct strings)],
      "correct_option_index": 0,
      "explanation": "string"
    }
  ]
}

${hasText ? `Study Material:\n${combinedText}` : "Create the quiz from the attached lecture document/image."}`;

    try {
      const contentBlocks = buildContentBlocks({
        promptText,
        fileDataBase64: hasFile ? fileDataBase64 : undefined,
        fileMimeType: hasFile ? fileMimeType : undefined,
      });

      const interaction = await callAiWithRetry(() =>
        ai.interactions.create({
          model: hasFile ? FAST_MULTIMODAL_MODEL : TEXT_SUMMARY_MODEL,
          input: contentBlocks,
          system_instruction: systemInstruction,
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
          },
        })
      );

      const rawOutput = extractInteractionText(interaction);
      if (!rawOutput) {
        res.status(502).json({
          error: msg(
            outputLanguage,
            "تعذر إنشاء الاختبار حالياً. يرجى المحاولة مجدداً.",
            "Could not generate the quiz right now. Please try again."
          ),
        });
        return;
      }

      const parsedOut = parseJsonSafely<{
        quiz_questions?: Array<{
          question_text: string;
          options: string[];
          correct_option_index: number;
          explanation: string;
        }>;
      }>(rawOutput);

      const sanitizedQuestions = (parsedOut.quiz_questions || [])
        .filter((q) => q && typeof q.question_text === "string" && Array.isArray(q.options) && q.options.length >= 2)
        .map((q) => ({
          question_text: q.question_text,
          options: q.options.slice(0, 6),
          correct_option_index: Math.max(
            0,
            Math.min(Math.min(q.options.length, 6) - 1, Number(q.correct_option_index) || 0)
          ),
          explanation: q.explanation || "",
        }));

      res.json({ ok: true, questions: sanitizedQuestions });
    } catch (err) {
      handleAiError(err, res, outputLanguage, "study/quiz");
    } finally {
      activeAiRequests.delete(userId);
    }
  }
);

// 3. Combined Analyze Endpoint (backward-compatible full summary + quiz)
app.post(
  "/api/study/analyze",
  aiLimiter,
  requireVerifiedMember,
  async (req: AuthenticatedRequest, res: Response) => {
    const lang = getReqLang(req.body);
    if (!ai) {
      res.status(503).json({
        error: msg(
          lang,
          "خدمة مساعد الدراسة الذكي غير متاحة حالياً. يرجى المحاولة لاحقاً.",
          "AI Study Assistant is not available right now. Please try again later."
        ),
      });
      return;
    }

    const parsed = StudyAnalyzeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: msg(
          lang,
          "يرجى التحقق من البيانات المدخلة وحجم الملف المرفق.",
          "Please check your input fields and attachment size."
        ),
      });
      return;
    }

    const {
      title,
      language,
      rawText,
      fileDataBase64,
      fileMimeType,
      universityName,
      facultyName,
      subjectName,
      difficulty,
      quizQuestionCount,
      optionsCount,
      outputLanguage,
    } = parsed.data;

    const hasText = rawText.trim().length >= 20;
    const hasFile = Boolean(fileDataBase64 && fileMimeType);

    if (!hasText && !hasFile) {
      res.status(400).json({
        error: msg(
          outputLanguage,
          "يرجى إدخال نص المحاضرة (20 حرفاً على الأقل) أو إرفاق ملف PDF أو صورة واضحة.",
          "Please enter at least 20 characters of lecture text or attach a PDF/image."
        ),
      });
      return;
    }

    const fileErr = validateAttachment(fileDataBase64, fileMimeType, outputLanguage);
    if (fileErr) {
      res.status(400).json({ error: fileErr });
      return;
    }

    const userId = req.authUser!.id;
    if (activeAiRequests.has(userId)) {
      res.status(429).json({
        error: msg(
          outputLanguage,
          "لديك طلب تحليل قيد التنفيذ حالياً. يرجى انتظار انتهائه.",
          "You already have a request in progress. Please wait for it to finish."
        ),
      });
      return;
    }

    activeAiRequests.add(userId);
    const targetLangLabel =
      outputLanguage === "en" ? "English" : "Arabic (العربية الفصحى الواضحة)";
    const contextLine = [
      universityName ? `University: ${universityName}` : "",
      facultyName ? `Faculty: ${facultyName}` : "",
      subjectName ? `Subject: ${subjectName}` : "",
      `Lecture source language: ${language}`,
    ]
      .filter(Boolean)
      .join(" | ");

    const systemInstruction = `You are a distinguished university academic tutor helping Syrian university students master their lectures.
Analyze the provided lecture carefully and write the entire output in ${targetLangLabel} (you may keep original technical terms in parentheses when helpful).
Produce accurate, faithful, exam-ready educational content grounded strictly in the provided lecture without inventing unsupported facts.
Respond ONLY with valid JSON matching the requested schema.`;

    const promptText = `Lecture Title: ${title}
${contextLine ? `Context: ${contextLine}` : ""}
Quiz Difficulty: ${difficulty}
Number of Multiple-Choice Quiz Questions to generate: ${quizQuestionCount}
Options per question: ${optionsCount}

Generate a single valid JSON object (no markdown fences) containing:
${SUMMARY_JSON_CONTRACT}
AND add:
"quiz_questions": [
  {
    "question_text": "string",
    "options": ["option1", ... (${optionsCount} options)],
    "correct_option_index": 0,
    "explanation": "string"
  }
] (exactly ${quizQuestionCount} items).

${hasText ? `Lecture Text:\n${rawText.trim()}` : "Analyze the attached lecture file thoroughly."}`;

    try {
      const contentBlocks = buildContentBlocks({
        promptText,
        fileDataBase64: hasFile ? fileDataBase64 : undefined,
        fileMimeType: hasFile ? fileMimeType : undefined,
      });

      const interaction = await callAiWithRetry(() =>
        ai.interactions.create({
          model: hasFile ? FAST_MULTIMODAL_MODEL : TEXT_SUMMARY_MODEL,
          input: contentBlocks,
          system_instruction: systemInstruction,
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
          },
        })
      );

      const rawOutput = extractInteractionText(interaction);
      if (!rawOutput) {
        res.status(502).json({
          error: msg(
            outputLanguage,
            "تعذر تحليل المحاضرة حالياً. يرجى المحاولة مجدداً.",
            "Could not analyze the lecture right now. Please try again."
          ),
        });
        return;
      }

      const rawJson = parseJsonSafely<Record<string, unknown>>(rawOutput);
      const summary = normalizeSummaryResult(
        rawJson,
        title,
        [universityName, facultyName, subjectName].filter(Boolean).join(" — ")
      );
      res.json({
        ok: true,
        result: {
          ...summary,
          quiz_questions: Array.isArray(rawJson.quiz_questions) ? rawJson.quiz_questions : [],
        },
      });
    } catch (err) {
      handleAiError(err, res, outputLanguage, "study/analyze");
    } finally {
      activeAiRequests.delete(userId);
    }
  }
);

// Fallback error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error("[server] unhandled error:", err.message);
  if (err.message.includes("entity too large")) {
    res.status(413).json({
      error: "حجم الملف المرفق كبير جداً. الحد الأقصى لملف PDF هو 11 ميغابايت.",
    });
    return;
  }
  res.status(500).json({ error: "حدث خطأ غير متوقع. يرجى المحاولة لاحقاً." });
});

async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`TULLAB PRO server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
