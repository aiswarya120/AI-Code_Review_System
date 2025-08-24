import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

type Severity = 'error' | 'warning' | 'info';

interface Issue {
  line: number;
  col?: number;
  message: string;
  severity: Severity;
  ruleId?: string;
}

@Component({
  selector: 'app-editor',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './editor.html',
  styleUrls: ['./editor.css'],
})
export class Editor {
  // UI state
  language = 'javascript';
  filename = '';
  auto = false;

  // Code box
  code = `// Paste your code here and click Review
function greet(name){
  var msg = "Hello, " + name // missing semicolon on purpose
  console.log(msg)
}
greet("World");
`;

  // Results
  summary = '';
  errors: Issue[] = [];
  warnings: Issue[] = [];
  suggestions: string[] = [];
  metrics = { lines: 0, approxComplexity: 1, language: this.language };

  private debounce: any;

  onTyping() {
    if (!this.auto) return;
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => this.review(), 400);
  }

  onPickFile(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const f = input.files?.[0]; if (!f) return;
    this.filename = f.name;
    f.text().then(txt => {
      this.code = txt;
      this.language = this.detectLanguageFromName(f.name) || this.language;
      if (this.auto) this.review();
    });
  }

  detectLanguageFromName(name: string): string | null {
    const ext = (name.split('.').pop() || '').toLowerCase();
    const map: Record<string, string> = {
      ts:'typescript', js:'javascript', mjs:'javascript', cjs:'javascript',
      py:'python', java:'java', c:'c', h:'c', cc:'cpp', cpp:'cpp', cs:'csharp',
      go:'go', rs:'rust', php:'php', rb:'ruby', kt:'kotlin', swift:'swift',
      sql:'sql', json:'json', html:'html', htm:'html', css:'css'
    };
    return map[ext] || null;
    }

  setLanguage(l: string) { this.language = l; }

  clear() {
    this.code = '';
    this.errors = [];
    this.warnings = [];
    this.suggestions = [];
    this.summary = '';
    this.metrics = { lines: 0, approxComplexity: 1, language: this.language };
  }

  // ---- Core analysis (mock, local) ----
  review() {
    const text = this.code || '';
    const lines = text.split(/\r?\n/);
    const errs: Issue[] = [];
    const warns: Issue[] = [];
    const sugg: string[] = [];

    // Generic checks (language-agnostic)
    lines.forEach((line, i) => {
      const ln = i + 1;

      if (line.length > 120) {
        warns.push({ line: ln, message: 'Line too long (>120 chars).', severity: 'warning', ruleId: 'line-length' });
      }
      if (/\s+$/.test(line)) {
        sugg.push(`Line ${ln}: trailing whitespace. Consider trimming.`);
      }
      if (/^\t+/.test(line)) {
        sugg.push(`Line ${ln}: starts with tab(s). Prefer spaces for indentation.`);
      }
    });

    // TODO/FIXME
    const todoCount = (text.match(/(?:TODO|FIXME)/g) || []).length;
    if (todoCount) warns.push({ line: 1, message: `Found ${todoCount} TODO/FIXME comment(s).`, severity: 'warning', ruleId: 'todo' });

    // Basic complexity approximation
    const complexity = (text.match(/\b(if|for|while|case|catch)\b/g) || []).length
                      + (text.match(/&&|\|\|/g) || []).length + 1;

    const lang = this.language.toLowerCase();

    // // Language-specific heuristics
    // if (lang === 'javascript' || lang === 'typescript') {
    //   // console usage
    //   const cons = (text.match(/console\./g) || []).length;
    //   if (cons) warns.push({ line: 1, message: `Found ${cons} console statement(s). Remove or guard in production.`, severity: 'warning', ruleId: 'console' });

    //   // var usage
    //   const varCount = (text.match(/\bvar\b/g) || []).length;
    //   if (varCount) sugg.push(`Use 'let' or 'const' instead of 'var' in ${varCount} place(s).`);

    //   // naïve missing semicolon suggestion
    //   lines.forEach((l, i) => {
    //     const t = l.trim();
    //     if (!t) return;
    //     if (!/[;{]$/.test(t) && /[\w"')\]]$/.test(t)) {
    //       sugg.push(`Consider adding a semicolon at line ${i + 1} (style preference).`);
    //     }
    //   });

    //   // blind unused variable guess
    //   const decls = Array.from(text.matchAll(/\b(?:let|const|var)\s+([a-zA-Z_$][\w$]*)/g)).map(m => m[1]);
    //   decls.forEach(name => {
    //     const occ = (text.match(new RegExp(`\\b${name}\\b`, 'g')) || []).length;
    //     if (occ <= 1) sugg.push(`Variable '${name}' seems unused.`);
    //   });
    // }

    if (lang === 'python') {
      if (/^\s*print\s+[^(]/m.test(text)) {
        warns.push({ line: 1, message: 'Use print() with parentheses (Python 3).', severity: 'warning', ruleId: 'print3' });
      }
      const tabs = (text.match(/^\t+/gm) || []).length;
      if (tabs) sugg.push(`Detected ${tabs} line(s) starting with tabs. PEP 8 prefers 4 spaces.`);
    }

    if (['java','c','cpp','csharp','go','kotlin','swift'].includes(lang)) {
      const dbg = (text.match(/\bSystem\.out\.println|printf|println\(/g) || []).length;
      if (dbg) warns.push({ line: 1, message: `Found ${dbg} debug print(s). Remove in production.`, severity: 'warning', ruleId: 'debug-print' });
    }

    this.errors = errs;
    this.warnings = warns;
    this.suggestions = sugg;

    this.metrics = { lines: lines.length, approxComplexity: complexity, language: this.language };
    this.summary = `Analyzed ${lines.length} line(s) of ${this.language}. Found ${errs.length} error(s), ${warns.length} warning(s), ${sugg.length} suggestion(s).`;
  }

  exportReport() {
    const r = {
      summary: this.summary,
      metrics: this.metrics,
      errors: this.errors.map(e => `Line ${e.line}: ${e.message}`),
      warnings: this.warnings.map(w => `Line ${w.line}: ${w.message}`),
      suggestions: this.suggestions
    };

    const md =
`# AI Code Review Report

**Language:** ${r.metrics.language}  
**Lines:** ${r.metrics.lines}  
**Approx. Complexity:** ${r.metrics.approxComplexity}

## Summary
${r.summary}

${r.errors.length ? '## Errors\n' + r.errors.map(e => '- ' + e).join('\n') + '\n' : ''}
${r.warnings.length ? '## Warnings\n' + r.warnings.map(w => '- ' + w).join('\n') + '\n' : ''}
${r.suggestions.length ? '## Suggestions\n' + r.suggestions.map(s => '- ' + s).join('\n') + '\n' : ''}`;

    const blob = new Blob([md], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = this.filename ? this.filename.replace(/\.[^.]+$/, '') + '-review.md' : 'code-review-report.md';
    a.click();
    URL.revokeObjectURL(a.href);
  }
}


