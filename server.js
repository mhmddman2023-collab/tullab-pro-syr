// server.ts
import dotenv from "dotenv";
import express from "express";
import rateLimit from "express-rate-limit";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { z } from "zod";
import { GoogleGenAI } from "@google/genai";
import { createClient } from "@supabase/supabase-js";
import { createServer as createViteServer } from "vite";
dotenv.config();
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT || 3e3);
var isProduction = process.env.NODE_ENV === "production";
function normalizeSupabaseUrl(raw) {
  let cleaned = (raw || "").trim();
  if (cleaned.startsWith('"') && cleaned.endsWith('"') || cleaned.startsWith("'") && cleaned.endsWith("'")) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (!cleaned) return "";
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:" || !parsed.hostname) {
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
function createSafeSupabaseClient(url, key) {
  if (!url || !key) return null;
  try {
    return createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
  } catch (err) {
    console.warn(
      "[supabase] failed to initialize client:",
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}
var rawServerSupabaseUrl = normalizeSupabaseUrl(process.env.SUPABASE_URL);
var rawClientSupabaseUrl = normalizeSupabaseUrl(process.env.VITE_SUPABASE_URL);
if (rawServerSupabaseUrl && rawClientSupabaseUrl && rawServerSupabaseUrl !== rawClientSupabaseUrl) {
  console.warn("[supabase] SUPABASE_URL and VITE_SUPABASE_URL origins differ; using SUPABASE_URL.");
}
if ((process.env.SUPABASE_URL || "").trim() && !rawServerSupabaseUrl) {
  console.warn("[supabase] SUPABASE_URL is not a valid HTTP/HTTPS URL; ignoring it.");
}
if ((process.env.VITE_SUPABASE_URL || "").trim() && !rawClientSupabaseUrl) {
  console.warn("[supabase] VITE_SUPABASE_URL is not a valid HTTP/HTTPS URL; ignoring it.");
}
var supabaseUrl = rawServerSupabaseUrl || rawClientSupabaseUrl;
var supabaseAnonKey = (process.env.VITE_SUPABASE_ANON_KEY || "").trim();
var supabaseServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
var supabaseAdmin = createSafeSupabaseClient(supabaseUrl, supabaseServiceKey);
var supabaseAuthVerifier = createSafeSupabaseClient(
  supabaseUrl,
  supabaseServiceKey || supabaseAnonKey
);
var geminiApiKey = process.env.GEMINI_API_KEY || "";
var ai = geminiApiKey ? new GoogleGenAI({
  apiKey: geminiApiKey,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } }
}) : null;
var app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});
app.use(express.json({ limit: "22mb" }));
var apiLimiter = rateLimit({
  windowMs: 60 * 1e3,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "\u062A\u0645 \u062A\u062C\u0627\u0648\u0632 \u0627\u0644\u062D\u062F \u0627\u0644\u0645\u0633\u0645\u0648\u062D \u0645\u0646 \u0627\u0644\u0637\u0644\u0628\u0627\u062A. \u064A\u0631\u062C\u0649 \u0627\u0644\u0627\u0646\u062A\u0638\u0627\u0631 \u0642\u0644\u064A\u0644\u0627\u064B \u0648\u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0645\u062C\u062F\u062F\u0627\u064B." }
});
var aiLimiter = rateLimit({
  windowMs: 60 * 1e3,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "\u064A\u0631\u062C\u0649 \u0627\u0644\u0627\u0646\u062A\u0638\u0627\u0631 \u062F\u0642\u064A\u0642\u0629 \u0642\u0628\u0644 \u0625\u0631\u0633\u0627\u0644 \u0637\u0644\u0628 \u062F\u0631\u0627\u0633\u0629 \u062C\u062F\u064A\u062F." }
});
app.use("/api", apiLimiter);
var activeAiRequests = /* @__PURE__ */ new Set();
var MAX_PDF_BYTES = 11 * 1024 * 1024;
var MAX_IMAGE_BYTES = 12 * 1024 * 1024;
var MAX_RAW_TEXT_LENGTH = 15e4;
var CHUNK_THRESHOLD_CHARS = 24e3;
var CHUNK_TARGET_CHARS = 2e4;
var CHUNK_OVERLAP_CHARS = 400;
var MAX_CHUNKS = 8;
var AI_TIMEOUT_MS = 9e4;
var TEXT_SUMMARY_MODEL = "gemini-3.5-flash-lite";
var FAST_MULTIMODAL_MODEL = "gemini-3.5-flash-lite";
function msg(lang, ar, en) {
  return lang === "en" ? en : ar;
}
function getReqLang(body) {
  if (body && typeof body === "object" && body.outputLanguage === "en") {
    return "en";
  }
  return "ar";
}
function estimateBase64Bytes(base64) {
  const clean = base64.includes(",") ? base64.split(",")[1] : base64;
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(clean.length * 3 / 4) - padding);
}
function verifyFileMagicBytes(base64, mimeType) {
  try {
    const clean = base64.includes(",") ? base64.split(",")[1] : base64;
    const head = Buffer.from(clean.slice(0, 32), "base64");
    if (head.length < 4) return false;
    if (mimeType === "application/pdf") {
      return head.slice(0, 5).toString("ascii") === "%PDF-";
    }
    if (mimeType === "image/jpeg") {
      return head[0] === 255 && head[1] === 216 && head[2] === 255;
    }
    if (mimeType === "image/png") {
      return head[0] === 137 && head[1] === 80 && head[2] === 78 && head[3] === 71;
    }
    if (mimeType === "image/webp") {
      return head.length >= 12 && head.slice(0, 4).toString("ascii") === "RIFF" && head.slice(8, 12).toString("ascii") === "WEBP";
    }
    return false;
  } catch {
    return false;
  }
}
async function withTimeout(promise, ms) {
  let timer;
  const timeoutPromise = new Promise((_resolve, reject) => {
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
function buildContentBlocks(params) {
  const blocks = [];
  if (params.fileDataBase64 && params.fileMimeType) {
    const cleanBase64 = params.fileDataBase64.includes(",") ? params.fileDataBase64.split(",")[1] : params.fileDataBase64;
    if (params.fileMimeType === "application/pdf") {
      blocks.push({
        type: "document",
        mime_type: "application/pdf",
        data: cleanBase64
      });
    } else {
      blocks.push({
        type: "image",
        mime_type: params.fileMimeType,
        data: cleanBase64
      });
    }
  }
  blocks.push({ type: "text", text: params.promptText });
  return blocks;
}
function validateAttachment(fileDataBase64, fileMimeType, lang) {
  if (!fileDataBase64 && !fileMimeType) return null;
  if (!fileDataBase64 || !fileMimeType) {
    return msg(lang, "\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0645\u0644\u0641 \u0627\u0644\u0645\u0631\u0641\u0642 \u063A\u064A\u0631 \u0645\u0643\u062A\u0645\u0644\u0629.", "Attachment data is incomplete.");
  }
  if (!ALLOWED_MIME_TYPES.has(fileMimeType)) {
    return msg(
      lang,
      "\u0635\u064A\u063A\u0629 \u0627\u0644\u0645\u0644\u0641 \u063A\u064A\u0631 \u0645\u062F\u0639\u0648\u0645\u0629. \u0627\u0644\u0635\u064A\u063A \u0627\u0644\u0645\u0642\u0628\u0648\u0644\u0629: PDF, JPG, JPEG, PNG, WEBP.",
      "Unsupported file format. Accepted: PDF, JPG, JPEG, PNG, WEBP."
    );
  }
  const bytes = estimateBase64Bytes(fileDataBase64);
  if (fileMimeType === "application/pdf" && bytes > MAX_PDF_BYTES) {
    return msg(
      lang,
      "\u062D\u062C\u0645 \u0645\u0644\u0641 PDF \u064A\u062A\u062C\u0627\u0648\u0632 \u0627\u0644\u062D\u062F \u0627\u0644\u0623\u0642\u0635\u0649 \u0627\u0644\u0645\u0633\u0645\u0648\u062D (11 \u0645\u064A\u063A\u0627\u0628\u0627\u064A\u062A).",
      "PDF file exceeds the maximum allowed size (11 MB)."
    );
  }
  if (fileMimeType !== "application/pdf" && bytes > MAX_IMAGE_BYTES) {
    return msg(
      lang,
      "\u062D\u062C\u0645 \u0627\u0644\u0635\u0648\u0631\u0629 \u0628\u0639\u062F \u0627\u0644\u062A\u062D\u0633\u064A\u0646 \u0644\u0627 \u064A\u0632\u0627\u0644 \u0643\u0628\u064A\u0631\u0627\u064B \u062C\u062F\u0627\u064B. \u064A\u0631\u062C\u0649 \u0627\u062E\u062A\u064A\u0627\u0631 \u0635\u0648\u0631\u0629 \u0623\u0635\u063A\u0631.",
      "The optimized image is still too large. Please choose a smaller image."
    );
  }
  if (!verifyFileMagicBytes(fileDataBase64, fileMimeType)) {
    return msg(
      lang,
      "\u062A\u0639\u0630\u0631 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0633\u0644\u0627\u0645\u0629 \u0627\u0644\u0645\u0644\u0641 \u0627\u0644\u0645\u0631\u0641\u0642. \u064A\u0631\u062C\u0649 \u0627\u062E\u062A\u064A\u0627\u0631 \u0645\u0644\u0641 \u0635\u0627\u0644\u062D.",
      "Could not verify the uploaded file format. Please choose a valid file."
    );
  }
  return null;
}
function extractInteractionText(interaction) {
  const direct = interaction.output_text?.trim();
  if (direct) return direct;
  if (Array.isArray(interaction.steps)) {
    const collected = [];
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
function parseJsonSafely(rawText) {
  let cleaned = rawText.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new SyntaxError("INVALID_AI_JSON");
  }
}
function toStringArray(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => typeof item === "string" ? item.trim() : "").filter(Boolean);
}
function normalizeSummaryResult(raw, fallbackTitle, fallbackSubject) {
  const lecture_title = typeof raw.lecture_title === "string" && raw.lecture_title.trim() ? raw.lecture_title.trim() : fallbackTitle;
  const subject_info = typeof raw.subject_info === "string" && raw.subject_info.trim() ? raw.subject_info.trim() : fallbackSubject;
  const executive_summary = typeof raw.executive_summary === "string" ? raw.executive_summary.trim() : "";
  const key_ideas = toStringArray(raw.key_ideas);
  const study_tips = toStringArray(raw.study_tips);
  const sections = Array.isArray(raw.sections) ? raw.sections.map((s) => {
    const obj = s && typeof s === "object" ? s : {};
    return {
      heading: typeof obj.heading === "string" ? obj.heading.trim() : "",
      summary: typeof obj.summary === "string" ? obj.summary.trim() : ""
    };
  }).filter((s) => s.heading || s.summary) : [];
  const difficult_concepts = Array.isArray(raw.difficult_concepts) ? raw.difficult_concepts.map((c) => {
    const obj = c && typeof c === "object" ? c : {};
    return {
      concept: typeof obj.concept === "string" ? obj.concept.trim() : "",
      explanation: typeof obj.explanation === "string" ? obj.explanation.trim() : ""
    };
  }).filter((c) => c.concept || c.explanation) : [];
  const glossary = Array.isArray(raw.glossary) ? raw.glossary.map((g) => {
    const obj = g && typeof g === "object" ? g : {};
    return {
      term: typeof obj.term === "string" ? obj.term.trim() : "",
      definition: typeof obj.definition === "string" ? obj.definition.trim() : ""
    };
  }).filter((g) => g.term || g.definition) : [];
  const practice_questions = Array.isArray(raw.practice_questions) ? raw.practice_questions.map((q) => {
    const obj = q && typeof q === "object" ? q : {};
    return {
      question: typeof obj.question === "string" ? obj.question.trim() : "",
      answer: typeof obj.answer === "string" ? obj.answer.trim() : ""
    };
  }).filter((q) => q.question && q.answer) : [];
  return {
    lecture_title,
    subject_info,
    executive_summary,
    key_ideas,
    sections,
    difficult_concepts,
    glossary,
    study_tips,
    practice_questions
  };
}
function splitTextIntoChunks(text, targetSize = CHUNK_TARGET_CHARS, overlap = CHUNK_OVERLAP_CHARS, maxChunks = MAX_CHUNKS) {
  const clean = text.trim();
  if (clean.length <= CHUNK_THRESHOLD_CHARS) return [clean];
  const chunks = [];
  let cursor = 0;
  while (cursor < clean.length && chunks.length < maxChunks) {
    let end = Math.min(clean.length, cursor + targetSize);
    if (end < clean.length) {
      const paraBreak = clean.lastIndexOf("\n\n", end);
      const lineBreak = clean.lastIndexOf("\n", end);
      const sentenceBreak = Math.max(
        clean.lastIndexOf(". ", end),
        clean.lastIndexOf("\u061F ", end),
        clean.lastIndexOf("! ", end),
        clean.lastIndexOf("\u061B ", end)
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
function isTransientAiError(err) {
  const status = err && typeof err === "object" && "status" in err ? Number(err.status) : 0;
  const errMsg = err instanceof Error ? err.message : String(err);
  if (status === 500 || status === 502 || status === 503 || status === 504) return true;
  if (errMsg.includes("ECONNRESET") || errMsg.includes("ETIMEDOUT") || errMsg.includes("fetch failed") || errMsg.includes("UNAVAILABLE") || errMsg.includes("INTERNAL")) {
    return true;
  }
  return false;
}
async function callAiWithRetry(fn, maxRetries = 1) {
  let lastErr;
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
var SUMMARY_JSON_CONTRACT = `Return ONLY a single valid JSON object (no markdown fences, no commentary) with these exact keys:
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
function handleAiError(err, res, lang, label) {
  const errMsg = err instanceof Error ? err.message : String(err);
  const status = err && typeof err === "object" && "status" in err ? Number(err.status) : void 0;
  console.error(`[${label}] error (status=${status ?? "n/a"}):`, errMsg.slice(0, 300));
  if (errMsg === "REQUEST_TIMEOUT" || status === 504) {
    res.status(504).json({
      error: msg(
        lang,
        "\u0627\u0633\u062A\u063A\u0631\u0642 \u0627\u0644\u062A\u062D\u0644\u064A\u0644 \u0648\u0642\u062A\u0627\u064B \u0623\u0637\u0648\u0644 \u0645\u0646 \u0627\u0644\u0645\u0639\u062A\u0627\u062F. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0645\u0631\u0629 \u0623\u062E\u0631\u0649 \u0623\u0648 \u062A\u0642\u0633\u064A\u0645 \u0627\u0644\u0645\u062D\u0627\u0636\u0631\u0629 \u0625\u0644\u0649 \u0623\u062C\u0632\u0627\u0621 \u0623\u0635\u063A\u0631.",
        "The request took too long to complete. Please try again or split the lecture into smaller parts."
      )
    });
    return;
  }
  if (status === 401 || status === 403 || errMsg.includes("API_KEY_INVALID") || errMsg.includes("PERMISSION_DENIED") || errMsg.includes("API key not valid")) {
    res.status(503).json({
      error: msg(
        lang,
        "\u062E\u062F\u0645\u0629 \u0627\u0644\u0630\u0643\u0627\u0621 \u0627\u0644\u0627\u0635\u0637\u0646\u0627\u0639\u064A \u063A\u064A\u0631 \u0645\u0647\u064A\u0623\u0629 \u0628\u0634\u0643\u0644 \u0635\u062D\u064A\u062D \u062D\u0627\u0644\u064A\u0627\u064B. \u064A\u0631\u062C\u0649 \u0627\u0644\u062A\u0648\u0627\u0635\u0644 \u0645\u0639 \u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u062A\u0637\u0628\u064A\u0642 \u0623\u0648 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0644\u0627\u062D\u0642\u0627\u064B.",
        "The AI service configuration needs attention right now. Please try again later."
      )
    });
    return;
  }
  if (status === 429 || errMsg.includes("429") || errMsg.includes("RESOURCE_EXHAUSTED")) {
    res.status(429).json({
      error: msg(
        lang,
        "\u062E\u062F\u0645\u0629 \u0627\u0644\u0630\u0643\u0627\u0621 \u0627\u0644\u0627\u0635\u0637\u0646\u0627\u0639\u064A \u0645\u0632\u062F\u062D\u0645\u0629 \u0623\u0648 \u062A\u062C\u0627\u0648\u0632\u062A \u062D\u062F \u0627\u0644\u0627\u0633\u062A\u062E\u062F\u0627\u0645 \u0627\u0644\u0645\u0624\u0642\u062A. \u064A\u0631\u062C\u0649 \u0627\u0644\u0627\u0646\u062A\u0638\u0627\u0631 \u0642\u0644\u064A\u0644\u0627\u064B \u0648\u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0645\u062C\u062F\u062F\u0627\u064B.",
        "The AI service is temporarily busy or rate-limited. Please wait a moment and try again."
      )
    });
    return;
  }
  if (status === 400 || errMsg.includes("INVALID_ARGUMENT")) {
    res.status(400).json({
      error: msg(
        lang,
        "\u062A\u0639\u0630\u0631 \u0642\u0631\u0627\u0621\u0629 \u0645\u062D\u062A\u0648\u0649 \u0627\u0644\u0645\u0644\u0641 \u0623\u0648 \u0627\u0644\u0646\u0635 \u0627\u0644\u0645\u0631\u0633\u0644. \u062A\u0623\u0643\u062F \u0623\u0646 \u0645\u0644\u0641 PDF \u063A\u064A\u0631 \u0645\u062D\u0645\u064A \u0628\u0643\u0644\u0645\u0629 \u0645\u0631\u0648\u0631 \u0648\u0623\u0646 \u0627\u0644\u0635\u0648\u0631\u0629 \u0648\u0627\u0636\u062D\u0629 \u0648\u063A\u064A\u0631 \u062A\u0627\u0644\u0641\u0629\u060C \u062B\u0645 \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629.",
        "Could not read the uploaded file or text. Ensure the PDF is not password-protected and the image is clear, then try again."
      )
    });
    return;
  }
  if (err instanceof SyntaxError || errMsg === "INVALID_AI_JSON") {
    res.status(502).json({
      error: msg(
        lang,
        "\u0639\u0627\u062F \u0631\u062F \u0627\u0644\u0630\u0643\u0627\u0621 \u0627\u0644\u0627\u0635\u0637\u0646\u0627\u0639\u064A \u0628\u0635\u064A\u063A\u0629 \u063A\u064A\u0631 \u0645\u0643\u062A\u0645\u0644\u0629. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0645\u0631\u0629 \u0623\u062E\u0631\u0649.",
        "The AI returned an incomplete formatted response. Please try again."
      )
    });
    return;
  }
  res.status(502).json({
    error: msg(
      lang,
      "\u062D\u062F\u062B \u062E\u0637\u0623 \u0623\u062B\u0646\u0627\u0621 \u0645\u0639\u0627\u0644\u062C\u0629 \u0627\u0644\u0645\u062D\u0627\u0636\u0631\u0629 \u0639\u0628\u0631 \u0627\u0644\u0630\u0643\u0627\u0621 \u0627\u0644\u0627\u0635\u0637\u0646\u0627\u0639\u064A. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0628\u0639\u062F \u0642\u0644\u064A\u0644.",
      "An error occurred while processing the lecture. Please try again shortly."
    )
  });
}
async function requireVerifiedMember(req, res, next) {
  const lang = getReqLang(req.body);
  if (!supabaseAuthVerifier) {
    res.status(503).json({
      error: msg(
        lang,
        "\u062E\u062F\u0645\u0629 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u062D\u0633\u0627\u0628 \u063A\u064A\u0631 \u0645\u0647\u064A\u0623\u0629 \u062D\u0627\u0644\u064A\u0627\u064B. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0644\u0627\u062D\u0642\u0627\u064B.",
        "Account verification service is not configured yet. Please try again later."
      )
    });
    return;
  }
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    res.status(401).json({
      error: msg(lang, "\u064A\u0631\u062C\u0649 \u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u062F\u062E\u0648\u0644 \u0644\u0644\u0648\u0635\u0648\u0644 \u0625\u0644\u0649 \u0647\u0630\u0647 \u0627\u0644\u062E\u062F\u0645\u0629.", "Please sign in to access this feature.")
    });
    return;
  }
  try {
    const { data, error } = await supabaseAuthVerifier.auth.getUser(token);
    if (error || !data?.user) {
      const errMsg = error?.message || "NO_USER";
      const errCode = error?.code || "";
      const errStatus = error?.status;
      console.warn(
        `[auth] getUser rejected (status=${errStatus ?? "n/a"}, code=${errCode || "n/a"}): ${errMsg.slice(0, 120)}`
      );
      const lower = errMsg.toLowerCase();
      if (errCode.startsWith("PGRST") || lower.includes("invalid api key") || lower.includes("invalid path") || lower.includes("fetch failed") || typeof errStatus === "number" && errStatus >= 500) {
        res.status(503).json({
          error: msg(
            lang,
            "\u062A\u0639\u0630\u0631 \u0627\u0644\u0627\u062A\u0635\u0627\u0644 \u0628\u062E\u062F\u0645\u0629 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u062D\u0633\u0627\u0628 \u062D\u0627\u0644\u064A\u0627\u064B. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0628\u0639\u062F \u0642\u0644\u064A\u0644.",
            "Could not reach the account verification service right now. Please try again shortly."
          )
        });
        return;
      }
      res.status(401).json({
        error: msg(
          lang,
          "\u0627\u0646\u062A\u0647\u062A \u0635\u0644\u0627\u062D\u064A\u0629 \u0627\u0644\u062C\u0644\u0633\u0629. \u064A\u0631\u062C\u0649 \u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u062F\u062E\u0648\u0644 \u0645\u062C\u062F\u062F\u0627\u064B.",
          "Your session expired. Please sign in again."
        )
      });
      return;
    }
    if (!data.user.email_confirmed_at) {
      res.status(403).json({
        error: msg(
          lang,
          "\u064A\u0631\u062C\u0649 \u062A\u0623\u0643\u064A\u062F \u0628\u0631\u064A\u062F\u0643 \u0627\u0644\u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A \u0623\u0648\u0644\u0627\u064B \u0644\u0644\u0627\u0633\u062A\u0641\u0627\u062F\u0629 \u0645\u0646 \u0647\u0630\u0647 \u0627\u0644\u062E\u062F\u0645\u0629.",
          "Please verify your email address first to use this feature."
        )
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
        "\u062A\u0639\u0630\u0631 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u062C\u0644\u0633\u0629 \u062D\u0627\u0644\u064A\u0627\u064B \u0628\u0633\u0628\u0628 \u0645\u0634\u0643\u0644\u0629 \u0627\u062A\u0635\u0627\u0644. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0645\u062C\u062F\u062F\u0627\u064B.",
        "Could not verify your session due to a connection issue. Please try again."
      )
    });
  }
}
var ALLOWED_MIME_TYPES = /* @__PURE__ */ new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp"
]);
var SummarySchema = z.object({
  title: z.string().trim().min(2).max(160),
  language: z.enum(["ar", "en", "fr", "mixed"]).default("ar"),
  rawText: z.string().max(MAX_RAW_TEXT_LENGTH).optional().default(""),
  instructions: z.string().max(2e3).optional().default(""),
  fileDataBase64: z.string().max(18e6).optional(),
  fileMimeType: z.string().optional(),
  universityName: z.string().max(160).optional(),
  facultyName: z.string().max(160).optional(),
  subjectName: z.string().max(160).optional(),
  outputLanguage: z.enum(["ar", "en"]).default("ar")
});
var QuizGenerateSchema = z.object({
  title: z.string().trim().min(2).max(160),
  language: z.enum(["ar", "en", "fr", "mixed"]).default("ar"),
  rawText: z.string().max(MAX_RAW_TEXT_LENGTH).optional().default(""),
  summaryText: z.string().max(MAX_RAW_TEXT_LENGTH).optional().default(""),
  fileDataBase64: z.string().max(18e6).optional(),
  fileMimeType: z.string().optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  quizQuestionCount: z.number().int().min(3).max(15).default(5),
  optionsCount: z.number().int().min(4).max(6).default(4),
  outputLanguage: z.enum(["ar", "en"]).default("ar")
});
var StudyAnalyzeSchema = z.object({
  title: z.string().trim().min(2).max(160),
  language: z.enum(["ar", "en", "fr", "mixed"]).default("ar"),
  rawText: z.string().max(MAX_RAW_TEXT_LENGTH).optional().default(""),
  fileDataBase64: z.string().max(18e6).optional(),
  fileMimeType: z.string().optional(),
  universityName: z.string().max(160).optional(),
  facultyName: z.string().max(160).optional(),
  subjectName: z.string().max(160).optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  quizQuestionCount: z.number().int().min(3).max(15).default(5),
  optionsCount: z.number().int().min(4).max(6).default(4),
  outputLanguage: z.enum(["ar", "en"]).default("ar")
});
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
      maxOptionsPerQuestion: 6
    }
  });
});
app.post(
  "/api/study/summarize",
  aiLimiter,
  requireVerifiedMember,
  async (req, res) => {
    const lang = getReqLang(req.body);
    if (!ai) {
      res.status(503).json({
        error: msg(
          lang,
          "\u062E\u062F\u0645\u0629 \u0645\u0633\u0627\u0639\u062F \u0627\u0644\u062F\u0631\u0627\u0633\u0629 \u0627\u0644\u0630\u0643\u064A \u063A\u064A\u0631 \u0645\u0647\u064A\u0623\u0629 \u062D\u0627\u0644\u064A\u0627\u064B. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0644\u0627\u062D\u0642\u0627\u064B.",
          "AI Study Assistant is not configured right now. Please try again later."
        )
      });
      return;
    }
    const parsed = SummarySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: msg(
          lang,
          "\u064A\u0631\u062C\u0649 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0645\u062F\u062E\u0644\u0629 (\u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u0645\u062D\u0627\u0636\u0631\u0629\u060C \u0637\u0648\u0644 \u0627\u0644\u0646\u0635 \u062D\u062A\u0649 150,000 \u062D\u0631\u0641\u060C \u0648\u062D\u062C\u0645 \u0627\u0644\u0645\u0644\u0641 \u0627\u0644\u0645\u0631\u0641\u0642).",
          "Please check your input fields (title, text length up to 150,000 chars, and attachment size)."
        )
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
      outputLanguage
    } = parsed.data;
    const cleanText = rawText.trim();
    const cleanInstructions = instructions.trim();
    const hasText = cleanText.length >= 20;
    const hasFile = Boolean(fileDataBase64 && fileMimeType);
    if (!hasText && !hasFile) {
      res.status(400).json({
        error: msg(
          outputLanguage,
          "\u064A\u0631\u062C\u0649 \u0625\u062F\u062E\u0627\u0644 \u0646\u0635 \u0627\u0644\u0645\u062D\u0627\u0636\u0631\u0629 (20 \u062D\u0631\u0641\u0627\u064B \u0639\u0644\u0649 \u0627\u0644\u0623\u0642\u0644) \u0623\u0648 \u0625\u0631\u0641\u0627\u0642 \u0645\u0644\u0641 PDF \u0623\u0648 \u0646\u0635\u064A \u0623\u0648 \u0635\u0648\u0631\u0629 \u0648\u0627\u0636\u062D\u0629.",
          "Please enter at least 20 characters of lecture text or attach a PDF, text document, or image."
        )
      });
      return;
    }
    const fileErr = validateAttachment(fileDataBase64, fileMimeType, outputLanguage);
    if (fileErr) {
      res.status(400).json({ error: fileErr });
      return;
    }
    const userId = req.authUser.id;
    if (activeAiRequests.has(userId)) {
      res.status(429).json({
        error: msg(
          outputLanguage,
          "\u0644\u062F\u064A\u0643 \u0637\u0644\u0628 \u062A\u062D\u0644\u064A\u0644 \u0642\u064A\u062F \u0627\u0644\u062A\u0646\u0641\u064A\u0630 \u062D\u0627\u0644\u064A\u0627\u064B. \u064A\u0631\u062C\u0649 \u0627\u0646\u062A\u0638\u0627\u0631 \u0627\u0646\u062A\u0647\u0627\u0626\u0647.",
          "You already have a request in progress. Please wait for it to finish."
        )
      });
      return;
    }
    activeAiRequests.add(userId);
    const targetLangLabel = outputLanguage === "en" ? "English" : "Arabic (\u0627\u0644\u0639\u0631\u0628\u064A\u0629 \u0627\u0644\u0641\u0635\u062D\u0649 \u0627\u0644\u0648\u0627\u0636\u062D\u0629)";
    const contextLine = [
      universityName ? `University: ${universityName}` : "",
      facultyName ? `Faculty: ${facultyName}` : "",
      subjectName ? `Subject: ${subjectName}` : "",
      `Lecture source language: ${language}`
    ].filter(Boolean).join(" | ");
    const instructionsBlock = cleanInstructions ? `
Student Focus Instructions (follow carefully while staying grounded in the lecture):
${cleanInstructions}
` : "";
    const systemInstruction = `You are a distinguished university academic tutor helping Syrian university students master their lectures.
Write the entire response in ${targetLangLabel} (you may keep original technical terms in parentheses when helpful).
Base EVERY statement strictly on the provided lecture material. Do NOT fabricate facts, dates, citations, or missing information. If a detail is absent from the source, omit it or state clearly that it was not mentioned in the provided material.
Respond ONLY with valid JSON matching the requested format.`;
    const fallbackSubject = [universityName, facultyName, subjectName].filter(Boolean).join(" \u2014 ");
    try {
      const chunks = !hasFile && hasText ? splitTextIntoChunks(cleanText) : [cleanText];
      let wasChunked = false;
      let synthesisMaterial = cleanText;
      if (!hasFile && chunks.length > 1) {
        wasChunked = true;
        const chunkNotes = [];
        for (let i = 0; i < chunks.length; i += 2) {
          const batch = chunks.slice(i, i + 2);
          const batchResults = await Promise.all(
            batch.map(async (chunk, offset) => {
              const partNum = i + offset + 1;
              const extractInteraction = await callAiWithRetry(
                () => ai.interactions.create({
                  model: FAST_MULTIMODAL_MODEL,
                  input: [
                    {
                      type: "text",
                      text: `Part ${partNum} of ${chunks.length} of lecture "${title}".
Extract ALL key ideas, headings, definitions, technical terms, formulas, examples, and facts from this part accurately without omitting important details. Write concise bullet notes in ${targetLangLabel}.

Lecture Part ${partNum}:
${chunk}`
                    }
                  ],
                  system_instruction: "You are an academic note-taker. Extract faithful, complete notes strictly from the provided text without inventing facts.",
                  store: false
                })
              );
              return `--- Part ${partNum}/${chunks.length} Notes ---
${extractInteractionText(extractInteraction)}`;
            })
          );
          chunkNotes.push(...batchResults);
        }
        synthesisMaterial = chunkNotes.join("\n\n");
      }
      const sourceDescription = hasFile ? hasText ? `Analyze the attached lecture document/image thoroughly AND combine it with the student-provided lecture text below:

${cleanText}` : "Analyze the attached lecture document/image thoroughly and accurately." : wasChunked ? `Synthesize ALL of the following extracted part notes from a long lecture (Parts 1 to ${chunks.length}) into one cohesive, comprehensive academic summary without dropping key topics from any part:

${synthesisMaterial}` : `Lecture Text:
${synthesisMaterial}`;
      const promptText = `Lecture Title: ${title}
${contextLine ? `Context: ${contextLine}` : ""}${instructionsBlock}

Generate a comprehensive, well-structured academic summary covering all of the lecture material.
${SUMMARY_JSON_CONTRACT}

${sourceDescription}`;
      const contentBlocks = buildContentBlocks({
        promptText,
        fileDataBase64: hasFile ? fileDataBase64 : void 0,
        fileMimeType: hasFile ? fileMimeType : void 0
      });
      const interaction = await callAiWithRetry(
        () => ai.interactions.create({
          model: hasFile ? FAST_MULTIMODAL_MODEL : TEXT_SUMMARY_MODEL,
          input: contentBlocks,
          system_instruction: systemInstruction,
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json"
          }
        })
      );
      const rawOutput = extractInteractionText(interaction);
      if (!rawOutput) {
        res.status(502).json({
          error: msg(
            outputLanguage,
            "\u0644\u0645 \u064A\u0631\u062C\u0639 \u0627\u0644\u0630\u0643\u0627\u0621 \u0627\u0644\u0627\u0635\u0637\u0646\u0627\u0639\u064A \u0645\u062D\u062A\u0648\u0649 \u0644\u0644\u0645\u0644\u062E\u0635. \u064A\u0631\u062C\u0649 \u0627\u0644\u062A\u0623\u0643\u062F \u0645\u0646 \u0648\u0636\u0648\u062D \u0627\u0644\u0646\u0635 \u0623\u0648 \u0627\u0644\u0645\u0644\u0641 \u0648\u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0645\u062C\u062F\u062F\u0627\u064B.",
            "The AI returned an empty summary. Please check that the text/file is clear and try again."
          )
        });
        return;
      }
      const parsedJson = parseJsonSafely(rawOutput);
      const result = normalizeSummaryResult(parsedJson, title, fallbackSubject);
      if (!result.executive_summary && result.key_ideas.length === 0 && result.sections.length === 0) {
        res.status(502).json({
          error: msg(
            outputLanguage,
            "\u062A\u0639\u0630\u0631 \u0627\u0633\u062A\u062E\u0644\u0627\u0635 \u0645\u0644\u062E\u0635 \u0645\u0641\u064A\u062F \u0645\u0646 \u0627\u0644\u0645\u062D\u062A\u0648\u0649 \u0627\u0644\u0645\u0631\u0641\u0642. \u064A\u0631\u062C\u0649 \u062A\u062C\u0631\u0628\u0629 \u0646\u0635 \u0623\u0637\u0648\u0644 \u0623\u0648 \u0635\u0648\u0631\u0629/\u0645\u0644\u0641 \u0623\u0648\u0636\u062D.",
            "Could not extract a meaningful summary from the provided material. Please try longer text or a clearer file."
          )
        });
        return;
      }
      res.json({
        ok: true,
        result,
        meta: {
          wasChunked,
          chunksProcessed: chunks.length
        }
      });
    } catch (err) {
      handleAiError(err, res, outputLanguage, "study/summarize");
    } finally {
      activeAiRequests.delete(userId);
    }
  }
);
app.post(
  "/api/study/quiz",
  aiLimiter,
  requireVerifiedMember,
  async (req, res) => {
    const lang = getReqLang(req.body);
    if (!ai) {
      res.status(503).json({
        error: msg(
          lang,
          "\u062E\u062F\u0645\u0629 \u0625\u0646\u0634\u0627\u0621 \u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0631\u0627\u062A \u063A\u064A\u0631 \u0645\u062A\u0627\u062D\u0629 \u062D\u0627\u0644\u064A\u0627\u064B. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0644\u0627\u062D\u0642\u0627\u064B.",
          "Quiz generation service is not available right now. Please try again later."
        )
      });
      return;
    }
    const parsed = QuizGenerateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: msg(
          lang,
          "\u064A\u0631\u062C\u0649 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0631 \u0648\u0627\u0644\u0645\u062D\u062A\u0648\u0649 \u0627\u0644\u0645\u062F\u062E\u0644.",
          "Please check your quiz settings and provided material."
        )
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
      outputLanguage
    } = parsed.data;
    const combinedText = [summaryText.trim(), rawText.trim()].filter(Boolean).join("\n\n");
    const hasText = combinedText.length >= 20;
    const hasFile = Boolean(fileDataBase64 && fileMimeType);
    if (!hasText && !hasFile) {
      res.status(400).json({
        error: msg(
          outputLanguage,
          "\u064A\u0631\u062C\u0649 \u0627\u062E\u062A\u064A\u0627\u0631 \u0645\u0644\u062E\u0635 \u0623\u0648 \u0625\u062F\u062E\u0627\u0644 \u0646\u0635 (20 \u062D\u0631\u0641\u0627\u064B \u0639\u0644\u0649 \u0627\u0644\u0623\u0642\u0644) \u0623\u0648 \u0625\u0631\u0641\u0627\u0642 \u0645\u0644\u0641 \u0644\u0625\u0646\u0634\u0627\u0621 \u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0631.",
          "Please select a summary, enter at least 20 characters of text, or attach a file."
        )
      });
      return;
    }
    const fileErr = validateAttachment(fileDataBase64, fileMimeType, outputLanguage);
    if (fileErr) {
      res.status(400).json({ error: fileErr });
      return;
    }
    const userId = req.authUser.id;
    if (activeAiRequests.has(userId)) {
      res.status(429).json({
        error: msg(
          outputLanguage,
          "\u0644\u062F\u064A\u0643 \u0637\u0644\u0628 \u0642\u064A\u062F \u0627\u0644\u062A\u0646\u0641\u064A\u0630 \u062D\u0627\u0644\u064A\u0627\u064B. \u064A\u0631\u062C\u0649 \u0627\u0646\u062A\u0638\u0627\u0631 \u0627\u0646\u062A\u0647\u0627\u0626\u0647.",
          "You already have a request in progress. Please wait for it to finish."
        )
      });
      return;
    }
    activeAiRequests.add(userId);
    const targetLangLabel = outputLanguage === "en" ? "English" : "Arabic (\u0627\u0644\u0639\u0631\u0628\u064A\u0629 \u0627\u0644\u0641\u0635\u062D\u0649 \u0627\u0644\u0648\u0627\u0636\u062D\u0629)";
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

${hasText ? `Study Material:
${combinedText}` : "Create the quiz from the attached lecture document/image."}`;
    try {
      const contentBlocks = buildContentBlocks({
        promptText,
        fileDataBase64: hasFile ? fileDataBase64 : void 0,
        fileMimeType: hasFile ? fileMimeType : void 0
      });
      const interaction = await callAiWithRetry(
        () => ai.interactions.create({
          model: hasFile ? FAST_MULTIMODAL_MODEL : TEXT_SUMMARY_MODEL,
          input: contentBlocks,
          system_instruction: systemInstruction,
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json"
          }
        })
      );
      const rawOutput = extractInteractionText(interaction);
      if (!rawOutput) {
        res.status(502).json({
          error: msg(
            outputLanguage,
            "\u062A\u0639\u0630\u0631 \u0625\u0646\u0634\u0627\u0621 \u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0631 \u062D\u0627\u0644\u064A\u0627\u064B. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0645\u062C\u062F\u062F\u0627\u064B.",
            "Could not generate the quiz right now. Please try again."
          )
        });
        return;
      }
      const parsedOut = parseJsonSafely(rawOutput);
      const sanitizedQuestions = (parsedOut.quiz_questions || []).filter((q) => q && typeof q.question_text === "string" && Array.isArray(q.options) && q.options.length >= 2).map((q) => ({
        question_text: q.question_text,
        options: q.options.slice(0, 6),
        correct_option_index: Math.max(
          0,
          Math.min(Math.min(q.options.length, 6) - 1, Number(q.correct_option_index) || 0)
        ),
        explanation: q.explanation || ""
      }));
      res.json({ ok: true, questions: sanitizedQuestions });
    } catch (err) {
      handleAiError(err, res, outputLanguage, "study/quiz");
    } finally {
      activeAiRequests.delete(userId);
    }
  }
);
app.post(
  "/api/study/analyze",
  aiLimiter,
  requireVerifiedMember,
  async (req, res) => {
    const lang = getReqLang(req.body);
    if (!ai) {
      res.status(503).json({
        error: msg(
          lang,
          "\u062E\u062F\u0645\u0629 \u0645\u0633\u0627\u0639\u062F \u0627\u0644\u062F\u0631\u0627\u0633\u0629 \u0627\u0644\u0630\u0643\u064A \u063A\u064A\u0631 \u0645\u062A\u0627\u062D\u0629 \u062D\u0627\u0644\u064A\u0627\u064B. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0644\u0627\u062D\u0642\u0627\u064B.",
          "AI Study Assistant is not available right now. Please try again later."
        )
      });
      return;
    }
    const parsed = StudyAnalyzeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: msg(
          lang,
          "\u064A\u0631\u062C\u0649 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0645\u062F\u062E\u0644\u0629 \u0648\u062D\u062C\u0645 \u0627\u0644\u0645\u0644\u0641 \u0627\u0644\u0645\u0631\u0641\u0642.",
          "Please check your input fields and attachment size."
        )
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
      outputLanguage
    } = parsed.data;
    const hasText = rawText.trim().length >= 20;
    const hasFile = Boolean(fileDataBase64 && fileMimeType);
    if (!hasText && !hasFile) {
      res.status(400).json({
        error: msg(
          outputLanguage,
          "\u064A\u0631\u062C\u0649 \u0625\u062F\u062E\u0627\u0644 \u0646\u0635 \u0627\u0644\u0645\u062D\u0627\u0636\u0631\u0629 (20 \u062D\u0631\u0641\u0627\u064B \u0639\u0644\u0649 \u0627\u0644\u0623\u0642\u0644) \u0623\u0648 \u0625\u0631\u0641\u0627\u0642 \u0645\u0644\u0641 PDF \u0623\u0648 \u0635\u0648\u0631\u0629 \u0648\u0627\u0636\u062D\u0629.",
          "Please enter at least 20 characters of lecture text or attach a PDF/image."
        )
      });
      return;
    }
    const fileErr = validateAttachment(fileDataBase64, fileMimeType, outputLanguage);
    if (fileErr) {
      res.status(400).json({ error: fileErr });
      return;
    }
    const userId = req.authUser.id;
    if (activeAiRequests.has(userId)) {
      res.status(429).json({
        error: msg(
          outputLanguage,
          "\u0644\u062F\u064A\u0643 \u0637\u0644\u0628 \u062A\u062D\u0644\u064A\u0644 \u0642\u064A\u062F \u0627\u0644\u062A\u0646\u0641\u064A\u0630 \u062D\u0627\u0644\u064A\u0627\u064B. \u064A\u0631\u062C\u0649 \u0627\u0646\u062A\u0638\u0627\u0631 \u0627\u0646\u062A\u0647\u0627\u0626\u0647.",
          "You already have a request in progress. Please wait for it to finish."
        )
      });
      return;
    }
    activeAiRequests.add(userId);
    const targetLangLabel = outputLanguage === "en" ? "English" : "Arabic (\u0627\u0644\u0639\u0631\u0628\u064A\u0629 \u0627\u0644\u0641\u0635\u062D\u0649 \u0627\u0644\u0648\u0627\u0636\u062D\u0629)";
    const contextLine = [
      universityName ? `University: ${universityName}` : "",
      facultyName ? `Faculty: ${facultyName}` : "",
      subjectName ? `Subject: ${subjectName}` : "",
      `Lecture source language: ${language}`
    ].filter(Boolean).join(" | ");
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

${hasText ? `Lecture Text:
${rawText.trim()}` : "Analyze the attached lecture file thoroughly."}`;
    try {
      const contentBlocks = buildContentBlocks({
        promptText,
        fileDataBase64: hasFile ? fileDataBase64 : void 0,
        fileMimeType: hasFile ? fileMimeType : void 0
      });
      const interaction = await callAiWithRetry(
        () => ai.interactions.create({
          model: hasFile ? FAST_MULTIMODAL_MODEL : TEXT_SUMMARY_MODEL,
          input: contentBlocks,
          system_instruction: systemInstruction,
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json"
          }
        })
      );
      const rawOutput = extractInteractionText(interaction);
      if (!rawOutput) {
        res.status(502).json({
          error: msg(
            outputLanguage,
            "\u062A\u0639\u0630\u0631 \u062A\u062D\u0644\u064A\u0644 \u0627\u0644\u0645\u062D\u0627\u0636\u0631\u0629 \u062D\u0627\u0644\u064A\u0627\u064B. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0645\u062C\u062F\u062F\u0627\u064B.",
            "Could not analyze the lecture right now. Please try again."
          )
        });
        return;
      }
      const rawJson = parseJsonSafely(rawOutput);
      const summary = normalizeSummaryResult(
        rawJson,
        title,
        [universityName, facultyName, subjectName].filter(Boolean).join(" \u2014 ")
      );
      const rawQuestions = Array.isArray(rawJson.quiz_questions) ? rawJson.quiz_questions : [];
      const sanitizedQuizQuestions = rawQuestions.filter(
        (q) => q && typeof q.question_text === "string" && Array.isArray(q.options) && q.options.length >= 2
      ).map((q) => {
        const cleanOptions = q.options.filter((opt) => typeof opt === "string").slice(0, 6);
        return {
          question_text: q.question_text,
          options: cleanOptions,
          correct_option_index: Math.max(
            0,
            Math.min(Math.max(0, cleanOptions.length - 1), Number(q.correct_option_index) || 0)
          ),
          explanation: typeof q.explanation === "string" ? q.explanation : ""
        };
      }).filter((q) => q.options.length >= 2);
      res.json({
        ok: true,
        result: {
          ...summary,
          quiz_questions: sanitizedQuizQuestions
        }
      });
    } catch (err) {
      handleAiError(err, res, outputLanguage, "study/analyze");
    } finally {
      activeAiRequests.delete(userId);
    }
  }
);
app.use((err, _req, res, _next) => {
  const errMsg = err instanceof Error ? err.message : String(err || "UNKNOWN_ERROR");
  const errType = err && typeof err === "object" && "type" in err ? String(err.type || "") : "";
  console.error("[server] unhandled error:", errMsg);
  if (errType === "entity.too.large" || errMsg.toLowerCase().includes("entity too large")) {
    res.status(413).json({
      error: "\u062D\u062C\u0645 \u0627\u0644\u0645\u0644\u0641 \u0627\u0644\u0645\u0631\u0641\u0642 \u0643\u0628\u064A\u0631 \u062C\u062F\u0627\u064B. \u0627\u0644\u062D\u062F \u0627\u0644\u0623\u0642\u0635\u0649 \u0644\u0645\u0644\u0641 PDF \u0647\u0648 11 \u0645\u064A\u063A\u0627\u0628\u0627\u064A\u062A."
    });
    return;
  }
  res.status(500).json({ error: "\u062D\u062F\u062B \u062E\u0637\u0623 \u063A\u064A\u0631 \u0645\u062A\u0648\u0642\u0639. \u064A\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0644\u0627\u062D\u0642\u0627\u064B." });
});
async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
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
