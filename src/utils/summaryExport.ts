import type {
  DifficultConcept,
  GlossaryItem,
  Language,
  PracticeQuestion,
  StudySection,
} from '../types';

export interface ExportableSummary {
  title: string;
  subject?: string | null;
  language: Language;
  createdAt?: string;
  executive_summary: string;
  key_ideas: string[];
  sections: StudySection[];
  difficult_concepts: DifficultConcept[];
  glossary: GlossaryItem[];
  study_tips: string[];
  practice_questions: PracticeQuestion[];
}

export function formatSummaryAsPlainText(summary: ExportableSummary): string {
  const isAr = summary.language === 'ar';
  const lines: string[] = [];

  lines.push(isAr ? 'TULLAB PRO | طلاب برو — ملخص محاضرة' : 'TULLAB PRO — Lecture Summary');
  lines.push('='.repeat(40));
  lines.push(summary.title);
  if (summary.subject) {
    lines.push(`${isAr ? 'المادة:' : 'Subject:'} ${summary.subject}`);
  }
  if (summary.createdAt) {
    lines.push(
      `${isAr ? 'التاريخ:' : 'Date:'} ${new Date(summary.createdAt).toLocaleDateString(
        isAr ? 'ar-SY' : 'en-US'
      )}`
    );
  }
  lines.push('');

  if (summary.executive_summary) {
    lines.push(isAr ? '## نظرة عامة' : '## Overview');
    lines.push(summary.executive_summary);
    lines.push('');
  }

  if (summary.key_ideas.length > 0) {
    lines.push(isAr ? '## النقاط الرئيسية' : '## Key Points');
    summary.key_ideas.forEach((idea, i) => lines.push(`${i + 1}. ${idea}`));
    lines.push('');
  }

  if (summary.sections.length > 0) {
    lines.push(isAr ? '## أقسام المحاضرة وشروحاتها' : '## Sections & Explanations');
    summary.sections.forEach((sec) => {
      lines.push(`### ${sec.heading}`);
      lines.push(sec.summary);
      lines.push('');
    });
  }

  if (summary.difficult_concepts.length > 0) {
    lines.push(
      isAr ? '## المفاهيم والتعريفات المهمة' : '## Important Definitions & Concepts'
    );
    summary.difficult_concepts.forEach((c) => {
      lines.push(`- ${c.concept}: ${c.explanation}`);
    });
    lines.push('');
  }

  if (summary.glossary.length > 0) {
    lines.push(isAr ? '## المصطلحات الأكاديمية' : '## Academic Glossary');
    summary.glossary.forEach((g) => {
      lines.push(`- ${g.term}: ${g.definition}`);
    });
    lines.push('');
  }

  if (summary.study_tips.length > 0) {
    lines.push(isAr ? '## نصائح للدراسة والحفظ' : '## Study Tips');
    summary.study_tips.forEach((tip) => lines.push(`• ${tip}`));
    lines.push('');
  }

  if (summary.practice_questions.length > 0) {
    lines.push(isAr ? '## أسئلة تدريبية مع إجابات' : '## Practice Questions');
    summary.practice_questions.forEach((pq, i) => {
      lines.push(`${i + 1}. ${pq.question}`);
      lines.push(`   ${isAr ? 'الإجابة:' : 'Answer:'} ${pq.answer}`);
    });
  }

  return lines.join('\n').trim();
}

export async function copySummaryText(summary: ExportableSummary): Promise<void> {
  const text = formatSummaryAsPlainText(summary);
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}

export async function shareSummaryNative(
  summary: ExportableSummary
): Promise<'shared' | 'copied'> {
  const text = formatSummaryAsPlainText(summary);
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: `${summary.title} — TULLAB PRO`,
        text,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw err;
      }
    }
  }
  await copySummaryText(summary);
  return 'copied';
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  styles: Partial<CSSStyleDeclaration>,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node.style, styles);
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

/**
 * Builds a clean, safe DOM tree (textContent only — zero raw HTML interpolation)
 * using explicit hex colors and Cairo / Plus Jakarta Sans fonts so Arabic shaping
 * and RTL bidi order render accurately in both print and PDF export.
 */
function buildAcademicSheetElement(summary: ExportableSummary, doc?: Document): HTMLElement {
  const targetDoc = doc ?? document;
  const isAr = summary.language === 'ar';
  const createEl = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    styles: Partial<CSSStyleDeclaration>,
    text?: string
  ) => {
    const node = targetDoc.createElement(tag);
    Object.assign(node.style, styles);
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const root = createEl('div', {
    width: '794px', // A4 width at 96 dpi
    boxSizing: 'border-box',
    padding: '32px 36px',
    backgroundColor: '#FFFFFF',
    color: '#1A1328',
    fontFamily: isAr
      ? "'Cairo', system-ui, -apple-system, sans-serif"
      : "'Plus Jakarta Sans', 'Cairo', system-ui, sans-serif",
    direction: isAr ? 'rtl' : 'ltr',
    textAlign: isAr ? 'right' : 'left',
    lineHeight: '1.65',
  });

  // Branded Header Banner
  const header = createEl('div', {
    background: 'linear-gradient(135deg, #2E1750 0%, #5B3AC2 100%)',
    borderRadius: '16px',
    padding: '20px 24px',
    color: '#FFFFFF',
    marginBottom: '22px',
    pageBreakInside: 'avoid',
  });

  const brandRow = createEl('div', {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '10px',
    fontSize: '12px',
    color: '#E4C981',
    fontWeight: '700',
    letterSpacing: '0.04em',
  });
  brandRow.appendChild(
    createEl('span', {}, isAr ? 'TULLAB PRO | طلاب برو' : 'TULLAB PRO | طلاب برو')
  );
  brandRow.appendChild(
    createEl(
      'span',
      { color: '#EDE7F6', fontWeight: '500' },
      new Date(summary.createdAt || Date.now()).toLocaleDateString(
        isAr ? 'ar-SY' : 'en-US'
      )
    )
  );
  header.appendChild(brandRow);

  header.appendChild(
    createEl(
      'h1',
      {
        margin: '0',
        fontSize: '22px',
        fontWeight: '800',
        lineHeight: '1.4',
        color: '#FFFFFF',
      },
      summary.title
    )
  );

  if (summary.subject) {
    header.appendChild(
      createEl(
        'div',
        {
          marginTop: '6px',
          fontSize: '13px',
          color: '#E6DCF7',
          fontWeight: '600',
        },
        `${isAr ? 'المادة:' : 'Subject:'} ${summary.subject}`
      )
    );
  }
  root.appendChild(header);

  const addSectionTitle = (titleText: string) => {
    const h = createEl(
      'h2',
      {
        margin: '18px 0 8px 0',
        paddingBottom: '5px',
        fontSize: '15px',
        fontWeight: '800',
        color: '#4F2987',
        borderBottom: '2px solid #E7DDF7',
        pageBreakAfter: 'avoid',
      },
      titleText
    );
    root.appendChild(h);
  };

  if (summary.executive_summary) {
    addSectionTitle(isAr ? 'نظرة عامة على المحاضرة' : 'Lecture Overview');
    root.appendChild(
      createEl(
        'p',
        {
          margin: '0 0 8px 0',
          fontSize: '13px',
          lineHeight: '1.8',
          whiteSpace: 'pre-line',
          color: '#2A2040',
          pageBreakInside: 'avoid',
        },
        summary.executive_summary
      )
    );
  }

  if (summary.key_ideas.length > 0) {
    addSectionTitle(isAr ? 'النقاط الرئيسية المهمة' : 'Key Points');
    summary.key_ideas.forEach((idea, i) => {
      const card = createEl('div', {
        backgroundColor: '#F7F3FD',
        borderRadius: '10px',
        padding: '9px 13px',
        marginBottom: '6px',
        fontSize: '12.5px',
        color: '#251B3B',
        pageBreakInside: 'avoid',
      });
      const num = createEl(
        'span',
        {
          fontWeight: '800',
          color: '#5B3AC2',
          marginInlineEnd: '6px',
        },
        `${i + 1}.`
      );
      card.appendChild(num);
      card.appendChild(targetDoc.createTextNode(idea));
      root.appendChild(card);
    });
  }

  if (summary.sections.length > 0) {
    addSectionTitle(isAr ? 'الأقسام والشروحات المنظمة' : 'Organized Sections & Explanations');
    summary.sections.forEach((sec) => {
      const box = createEl('div', {
        border: '1px solid #E6DDF5',
        borderRadius: '12px',
        padding: '12px 15px',
        marginBottom: '8px',
        backgroundColor: '#FFFFFF',
        pageBreakInside: 'avoid',
      });
      box.appendChild(
        createEl(
          'div',
          {
            fontSize: '13.5px',
            fontWeight: '700',
            color: '#2E1750',
            marginBottom: '4px',
          },
          sec.heading
        )
      );
      box.appendChild(
        createEl(
          'div',
          {
            fontSize: '12.5px',
            color: '#463A5E',
            lineHeight: '1.75',
          },
          sec.summary
        )
      );
      root.appendChild(box);
    });
  }

  if (summary.difficult_concepts.length > 0) {
    addSectionTitle(
      isAr ? 'التعريفات والمفاهيم المهمة' : 'Important Definitions & Concepts'
    );
    summary.difficult_concepts.forEach((c) => {
      const box = createEl('div', {
        backgroundColor: '#FBF9FF',
        borderInlineStart: '3px solid #7655D9',
        padding: '9px 13px',
        marginBottom: '7px',
        pageBreakInside: 'avoid',
      });
      box.appendChild(
        createEl(
          'div',
          { fontSize: '13px', fontWeight: '700', color: '#3E2074', marginBottom: '2px' },
          c.concept
        )
      );
      box.appendChild(
        createEl('div', { fontSize: '12.5px', color: '#463A5E' }, c.explanation)
      );
      root.appendChild(box);
    });
  }

  if (summary.glossary.length > 0) {
    addSectionTitle(isAr ? 'المسرد الأكاديمي للمصطلحات' : 'Academic Glossary');
    const grid = createEl('div', {
      display: 'grid',
      gridTemplateColumns: '1fr 1fr',
      gap: '8px',
      pageBreakInside: 'avoid',
    });
    summary.glossary.forEach((g) => {
      const cell = createEl('div', {
        backgroundColor: '#F7F3FD',
        borderRadius: '10px',
        padding: '8px 11px',
        pageBreakInside: 'avoid',
      });
      cell.appendChild(
        createEl(
          'div',
          { fontSize: '12px', fontWeight: '800', color: '#4F2987', marginBottom: '2px' },
          g.term
        )
      );
      cell.appendChild(
        createEl('div', { fontSize: '11.5px', color: '#463A5E' }, g.definition)
      );
      grid.appendChild(cell);
    });
    root.appendChild(grid);
  }

  if (summary.study_tips.length > 0) {
    addSectionTitle(isAr ? 'نصائح للدراسة والامتحان' : 'Study Tips');
    summary.study_tips.forEach((tip) => {
      const row = createEl(
        'div',
        {
          fontSize: '12.5px',
          color: '#2A2040',
          marginBottom: '5px',
          paddingInlineStart: '6px',
          pageBreakInside: 'avoid',
        },
        `• ${tip}`
      );
      root.appendChild(row);
    });
  }

  if (summary.practice_questions.length > 0) {
    addSectionTitle(isAr ? 'أسئلة تدريبية للمراجعة' : 'Practice Questions');
    summary.practice_questions.forEach((pq, i) => {
      const box = createEl('div', {
        border: '1px solid #EAE2F7',
        borderRadius: '10px',
        padding: '10px 13px',
        marginBottom: '7px',
        pageBreakInside: 'avoid',
      });
      box.appendChild(
        createEl(
          'div',
          { fontSize: '12.5px', fontWeight: '700', color: '#2E1750', marginBottom: '3px' },
          `${i + 1}. ${pq.question}`
        )
      );
      box.appendChild(
        createEl(
          'div',
          { fontSize: '12px', color: '#463A5E' },
          `${isAr ? 'الإجابة:' : 'Answer:'} ${pq.answer}`
        )
      );
      root.appendChild(box);
    });
  }

  // Footer
  const footer = createEl(
    'div',
    {
      marginTop: '24px',
      paddingTop: '10px',
      borderTop: '1px solid #EAE2F7',
      display: 'flex',
      justifyContent: 'space-between',
      fontSize: '11px',
      color: '#73658A',
      pageBreakInside: 'avoid',
    }
  );
  footer.appendChild(
    createEl('span', {}, isAr ? 'أُعدّ بواسطة مساعد الدراسة الذكي — طلاب برو' : 'Generated by TULLAB PRO AI Study Assistant')
  );
  footer.appendChild(createEl('span', {}, 'TULLAB PRO'));
  root.appendChild(footer);

  return root;
}

/**
 * Opens an isolated print iframe with safe DOM construction so printing works
 * cleanly on desktop & mobile without opening popups or injecting untrusted HTML.
 */
export function printSummary(summary: ExportableSummary): void {
  const isAr = summary.language === 'ar';
  const iframe = el('iframe', {
    position: 'fixed',
    right: '0',
    bottom: '0',
    width: '0',
    height: '0',
    border: '0',
    visibility: 'hidden',
  });
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!iframeDoc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }

  iframeDoc.open();
  iframeDoc.write('<!doctype html><html><head><meta charset="utf-8" /></head><body></body></html>');
  iframeDoc.close();

  iframeDoc.documentElement.lang = isAr ? 'ar' : 'en';
  iframeDoc.documentElement.dir = isAr ? 'rtl' : 'ltr';
  iframeDoc.title = `${summary.title} - TULLAB PRO`;

  // Copy loaded Google Font stylesheets so Arabic Cairo renders crisply
  document.querySelectorAll('link[rel="stylesheet"]').forEach((link) => {
    const href = link.getAttribute('href');
    if (href && href.includes('fonts.googleapis.com')) {
      const cloned = iframeDoc.createElement('link');
      cloned.rel = 'stylesheet';
      cloned.href = href;
      iframeDoc.head.appendChild(cloned);
    }
  });

  const pageStyle = iframeDoc.createElement('style');
  pageStyle.textContent = `
    @page { size: A4; margin: 12mm; }
    html, body { margin: 0; padding: 0; background: #fff; }
  `;
  iframeDoc.head.appendChild(pageStyle);

  const sheet = buildAcademicSheetElement(summary, iframeDoc);
  sheet.style.width = '100%';
  sheet.style.padding = '0';
  iframeDoc.body.appendChild(sheet);

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1500);
  }, 350);
}

/**
 * Generates and downloads a real multi-page A4 PDF with accurate Arabic shaping
 * and RTL layout using html2canvas-pro (browser HarfBuzz engine) + jsPDF.
 */
export async function downloadSummaryAsPdf(summary: ExportableSummary): Promise<void> {
  const [{ jsPDF }, html2canvasModule] = await Promise.all([
    import('jspdf'),
    import('html2canvas-pro'),
  ]);
  const html2canvas = html2canvasModule.default;

  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const host = el('div', {
    position: 'fixed',
    left: '-10000px',
    top: '0',
    width: '794px',
    backgroundColor: '#FFFFFF',
    zIndex: '-1',
  });
  const sheet = buildAcademicSheetElement(summary, document);
  host.appendChild(sheet);
  document.body.appendChild(host);

  try {
    const scale = 2;
    const canvas = await html2canvas(sheet, {
      scale,
      useCORS: true,
      backgroundColor: '#FFFFFF',
      windowWidth: 794,
    });

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageWidthMm = pdf.internal.pageSize.getWidth();
    const pageHeightMm = pdf.internal.pageSize.getHeight();
    const marginMm = 6;
    const usableWidthMm = pageWidthMm - marginMm * 2;
    const usableHeightMm = pageHeightMm - marginMm * 2;

    const pxPerMm = canvas.width / usableWidthMm;
    const pageSliceHeightPx = Math.floor(usableHeightMm * pxPerMm);

    let offsetPx = 0;
    let pageIndex = 0;

    while (offsetPx < canvas.height) {
      const sliceHeight = Math.min(pageSliceHeightPx, canvas.height - offsetPx);
      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      pageCanvas.height = sliceHeight;
      const ctx = pageCanvas.getContext('2d');
      if (!ctx) break;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
      ctx.drawImage(
        canvas,
        0,
        offsetPx,
        canvas.width,
        sliceHeight,
        0,
        0,
        canvas.width,
        sliceHeight
      );

      const imgData = pageCanvas.toDataURL('image/jpeg', 0.92);
      const sliceHeightMm = sliceHeight / pxPerMm;

      if (pageIndex > 0) pdf.addPage();
      pdf.addImage(imgData, 'JPEG', marginMm, marginMm, usableWidthMm, sliceHeightMm);

      offsetPx += sliceHeight;
      pageIndex += 1;
    }

    const safeFileName = summary.title
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 60) || 'summary';

    pdf.save(`TULLAB-PRO-${safeFileName}.pdf`);
  } finally {
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }
}
