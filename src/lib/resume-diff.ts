import type { ResumeData } from '../types/resume';

export type DiffStatus = 'added' | 'removed' | 'changed';

export interface ResumeFieldDiff {
  field: string;
  label: string;
  status: DiffStatus;
  before: string;
  after: string;
}

function formatList<T>(items: T[], formatter: (item: T) => string): string {
  return items.map(formatter).join('\n');
}

function compareField(
  diffs: ResumeFieldDiff[],
  field: string,
  label: string,
  before: string,
  after: string
): void {
  if (before === after) return;
  if (!before && after) {
    diffs.push({ field, label, status: 'added', before, after });
  } else if (before && !after) {
    diffs.push({ field, label, status: 'removed', before, after });
  } else {
    diffs.push({ field, label, status: 'changed', before, after });
  }
}

export function diffResumes(
  older: ResumeData,
  newer: ResumeData
): ResumeFieldDiff[] {
  const diffs: ResumeFieldDiff[] = [];

  compareField(diffs, 'header.name', 'Nome', older.header.name, newer.header.name);
  compareField(diffs, 'header.email', 'E-mail (cabeçalho)', older.header.email, newer.header.email);
  compareField(
    diffs,
    'header.currentRole',
    'Cargo atual',
    older.header.currentRole,
    newer.header.currentRole
  );
  compareField(
    diffs,
    'header.photo',
    'Foto de perfil',
    older.header.photo === newer.header.photo ? '' : older.header.photo ? '[Foto anterior]' : '',
    older.header.photo === newer.header.photo ? '' : newer.header.photo ? '[Nova foto]' : ''
  );

  compareField(
    diffs,
    'personal.cityState',
    'Cidade/Estado',
    older.personal.cityState,
    newer.personal.cityState
  );
  compareField(diffs, 'personal.phone', 'Telefone', older.personal.phone, newer.personal.phone);
  compareField(
    diffs,
    'goals.targetRoles',
    'Cargos desejados',
    older.goals.targetRoles.join(', '),
    newer.goals.targetRoles.join(', ')
  );
  compareField(diffs, 'summary', 'Resumo profissional', older.summary, newer.summary);

  compareField(
    diffs,
    'education',
    'Formação acadêmica',
    formatList(older.education, (e) => `${e.degree} — ${e.institution} (${e.period})`),
    formatList(newer.education, (e) => `${e.degree} — ${e.institution} (${e.period})`)
  );
  compareField(
    diffs,
    'courses',
    'Cursos',
    formatList(older.courses, (c) => `${c.name} — ${c.institution} (${c.period})`),
    formatList(newer.courses, (c) => `${c.name} — ${c.institution} (${c.period})`)
  );
  compareField(
    diffs,
    'experiences',
    'Experiências profissionais',
    formatList(
      older.experiences,
      (e) => `${e.role} @ ${e.company} (${e.period}): ${e.description}`
    ),
    formatList(
      newer.experiences,
      (e) => `${e.role} @ ${e.company} (${e.period}): ${e.description}`
    )
  );
  compareField(
    diffs,
    'languages',
    'Idiomas',
    formatList(older.languages, (l) => `${l.language} (${l.level})`),
    formatList(newer.languages, (l) => `${l.language} (${l.level})`)
  );
  compareField(
    diffs,
    'skills',
    'Habilidades',
    older.skills.join(', '),
    newer.skills.join(', ')
  );
  compareField(
    diffs,
    'template',
    'Modelo de PDF',
    `${older.template || 'classic'} (${older.templateLanguage || 'pt'})`,
    `${newer.template || 'classic'} (${newer.templateLanguage || 'pt'})`
  );

  return diffs;
}
