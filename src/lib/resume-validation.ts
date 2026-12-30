import {
  DEFAULT_PHOTO,
  type ResumeData,
  type EducationItem,
  type CourseItem,
  type ExperienceItem,
  type LanguageItem,
  type ResumeTemplate,
  type TemplateLanguage,
} from '../types/resume';

export const MAX_RESUME_PAYLOAD_BYTES = 2_500_000; // 2.5 MiB
export const MAX_PHOTO_DATA_URI_LENGTH = 1_500_000; // ~1.1 MiB binary image
export const MAX_PHOTO_FILE_BYTES = 1_000_000; // 1 MB raw upload limit

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

const PHOTO_DATA_URI_REGEX =
  /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

const LIMITS = {
  id: 100,
  shortText: 150,
  mediumText: 254,
  longText: 4000,
  summary: 5000,
  targetRoles: 20,
  education: 30,
  courses: 50,
  experiences: 30,
  languages: 20,
  skills: 100,
} as const;

export type ResumeValidationResult =
  | { ok: true; data: ResumeData }
  | { ok: false; error: string; details: string[] };

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function readString(
  obj: Record<string, unknown>,
  field: string,
  maxLen: number,
  errors: string[],
  prefix: string
): string {
  const val = obj[field];
  if (typeof val !== 'string') {
    errors.push(`${prefix}${field} deve ser uma string.`);
    return '';
  }
  if (val.length > maxLen) {
    errors.push(`${prefix}${field} excede o limite de ${maxLen} caracteres.`);
    return '';
  }
  return val;
}

export function isValidPhotoValue(photo: unknown): photo is string {
  if (typeof photo !== 'string') return false;
  if (photo === '' || photo === DEFAULT_PHOTO) return true;
  if (photo.length > MAX_PHOTO_DATA_URI_LENGTH) return false;
  return PHOTO_DATA_URI_REGEX.test(photo);
}

export function validateResumeData(input: unknown): ResumeValidationResult {
  const errors: string[] = [];

  if (!isRecord(input)) {
    return {
      ok: false,
      error: 'Formato de currículo inválido.',
      details: ['O corpo da requisição deve ser um objeto JSON.'],
    };
  }

  // Header
  if (!isRecord(input.header)) {
    errors.push('header é obrigatório e deve ser um objeto.');
  }
  const rawHeader = isRecord(input.header) ? input.header : {};
  const photo = rawHeader.photo;
  if (!isValidPhotoValue(photo)) {
    errors.push(
      `header.photo deve ser vazia, a foto padrão ou uma imagem JPEG/PNG/WebP em Base64 com no máximo ${MAX_PHOTO_DATA_URI_LENGTH} caracteres.`
    );
  }
  const header = {
    photo: isValidPhotoValue(photo) ? photo : DEFAULT_PHOTO,
    name: readString(rawHeader, 'name', LIMITS.shortText, errors, 'header.'),
    email: readString(rawHeader, 'email', LIMITS.mediumText, errors, 'header.'),
    currentRole: readString(rawHeader, 'currentRole', LIMITS.shortText, errors, 'header.'),
  };

  // Personal
  if (!isRecord(input.personal)) {
    errors.push('personal é obrigatório e deve ser um objeto.');
  }
  const rawPersonal = isRecord(input.personal) ? input.personal : {};
  const rawAge = rawPersonal.age;
  if (
    typeof rawAge !== 'number' ||
    !Number.isFinite(rawAge) ||
    !Number.isInteger(rawAge) ||
    rawAge < 0 ||
    rawAge > 120
  ) {
    errors.push('personal.age deve ser um número inteiro entre 0 e 120.');
  }
  const personal = {
    age: typeof rawAge === 'number' && Number.isInteger(rawAge) ? rawAge : 0,
    gender: readString(rawPersonal, 'gender', 60, errors, 'personal.'),
    lastUpdated: readString(rawPersonal, 'lastUpdated', 60, errors, 'personal.'),
    neighborhood: readString(rawPersonal, 'neighborhood', 120, errors, 'personal.'),
    cityState: readString(rawPersonal, 'cityState', 120, errors, 'personal.'),
    phone: readString(rawPersonal, 'phone', 40, errors, 'personal.'),
  };

  // Goals
  if (!isRecord(input.goals)) {
    errors.push('goals é obrigatório e deve ser um objeto.');
  }
  const rawGoals = isRecord(input.goals) ? input.goals : {};
  const rawTargetRoles = rawGoals.targetRoles;
  const targetRoles: string[] = [];
  if (!Array.isArray(rawTargetRoles)) {
    errors.push('goals.targetRoles deve ser uma lista.');
  } else if (rawTargetRoles.length > LIMITS.targetRoles) {
    errors.push(`goals.targetRoles excede o limite de ${LIMITS.targetRoles} itens.`);
  } else {
    rawTargetRoles.forEach((role, idx) => {
      if (typeof role !== 'string' || role.length > 100) {
        errors.push(`goals.targetRoles[${idx}] deve ser uma string de até 100 caracteres.`);
      } else {
        targetRoles.push(role);
      }
    });
  }
  const hideSalaryOnPDF = rawGoals.hideSalaryOnPDF;
  if (hideSalaryOnPDF !== undefined && typeof hideSalaryOnPDF !== 'boolean') {
    errors.push('goals.hideSalaryOnPDF deve ser booleano.');
  }
  const goals = {
    targetRoles,
    salaryMin: readString(rawGoals, 'salaryMin', 40, errors, 'goals.'),
    salaryDesired: readString(rawGoals, 'salaryDesired', 40, errors, 'goals.'),
    period: readString(rawGoals, 'period', 60, errors, 'goals.'),
    hideSalaryOnPDF: typeof hideSalaryOnPDF === 'boolean' ? hideSalaryOnPDF : false,
  };

  // Summary
  const summary = readString(input, 'summary', LIMITS.summary, errors, '');

  // Education
  const education: EducationItem[] = [];
  if (!Array.isArray(input.education)) {
    errors.push('education deve ser uma lista.');
  } else if (input.education.length > LIMITS.education) {
    errors.push(`education excede o limite de ${LIMITS.education} itens.`);
  } else {
    input.education.forEach((item, idx) => {
      if (!isRecord(item)) {
        errors.push(`education[${idx}] deve ser um objeto.`);
        return;
      }
      education.push({
        id: readString(item, 'id', LIMITS.id, errors, `education[${idx}].`),
        institution: readString(item, 'institution', 200, errors, `education[${idx}].`),
        degree: readString(item, 'degree', 200, errors, `education[${idx}].`),
        period: readString(item, 'period', 100, errors, `education[${idx}].`),
      });
    });
  }

  // Courses
  const courses: CourseItem[] = [];
  if (!Array.isArray(input.courses)) {
    errors.push('courses deve ser uma lista.');
  } else if (input.courses.length > LIMITS.courses) {
    errors.push(`courses excede o limite de ${LIMITS.courses} itens.`);
  } else {
    input.courses.forEach((item, idx) => {
      if (!isRecord(item)) {
        errors.push(`courses[${idx}] deve ser um objeto.`);
        return;
      }
      courses.push({
        id: readString(item, 'id', LIMITS.id, errors, `courses[${idx}].`),
        name: readString(item, 'name', 200, errors, `courses[${idx}].`),
        institution: readString(item, 'institution', 200, errors, `courses[${idx}].`),
        period: readString(item, 'period', 100, errors, `courses[${idx}].`),
      });
    });
  }

  // Experiences
  const experiences: ExperienceItem[] = [];
  if (!Array.isArray(input.experiences)) {
    errors.push('experiences deve ser uma lista.');
  } else if (input.experiences.length > LIMITS.experiences) {
    errors.push(`experiences excede o limite de ${LIMITS.experiences} itens.`);
  } else {
    input.experiences.forEach((item, idx) => {
      if (!isRecord(item)) {
        errors.push(`experiences[${idx}] deve ser um objeto.`);
        return;
      }
      experiences.push({
        id: readString(item, 'id', LIMITS.id, errors, `experiences[${idx}].`),
        role: readString(item, 'role', LIMITS.shortText, errors, `experiences[${idx}].`),
        company: readString(item, 'company', LIMITS.shortText, errors, `experiences[${idx}].`),
        sector: readString(item, 'sector', 120, errors, `experiences[${idx}].`),
        salaryFinal: readString(item, 'salaryFinal', 50, errors, `experiences[${idx}].`),
        period: readString(item, 'period', 100, errors, `experiences[${idx}].`),
        description: readString(item, 'description', LIMITS.longText, errors, `experiences[${idx}].`),
      });
    });
  }

  // Languages
  const languages: LanguageItem[] = [];
  if (!Array.isArray(input.languages)) {
    errors.push('languages deve ser uma lista.');
  } else if (input.languages.length > LIMITS.languages) {
    errors.push(`languages excede o limite de ${LIMITS.languages} itens.`);
  } else {
    input.languages.forEach((item, idx) => {
      if (!isRecord(item)) {
        errors.push(`languages[${idx}] deve ser um objeto.`);
        return;
      }
      languages.push({
        id: readString(item, 'id', LIMITS.id, errors, `languages[${idx}].`),
        language: readString(item, 'language', 80, errors, `languages[${idx}].`),
        level: readString(item, 'level', 80, errors, `languages[${idx}].`),
      });
    });
  }

  // Skills
  const skills: string[] = [];
  if (!Array.isArray(input.skills)) {
    errors.push('skills deve ser uma lista.');
  } else if (input.skills.length > LIMITS.skills) {
    errors.push(`skills excede o limite de ${LIMITS.skills} itens.`);
  } else {
    input.skills.forEach((skill, idx) => {
      if (typeof skill !== 'string' || skill.length > 80) {
        errors.push(`skills[${idx}] deve ser uma string de até 80 caracteres.`);
      } else {
        skills.push(skill);
      }
    });
  }

  // Template & language
  let template: ResumeTemplate = 'classic';
  if (input.template !== undefined) {
    if (input.template === 'classic' || input.template === 'modern') {
      template = input.template;
    } else {
      errors.push('template deve ser "classic" ou "modern".');
    }
  }

  let templateLanguage: TemplateLanguage = 'pt';
  if (input.templateLanguage !== undefined) {
    if (input.templateLanguage === 'pt' || input.templateLanguage === 'en') {
      templateLanguage = input.templateLanguage;
    } else {
      errors.push('templateLanguage deve ser "pt" ou "en".');
    }
  }

  if (errors.length > 0) {
    return {
      ok: false,
      error: 'Dados do currículo inválidos.',
      details: errors,
    };
  }

  return {
    ok: true,
    data: {
      header,
      personal,
      goals,
      summary,
      education,
      courses,
      experiences,
      languages,
      skills,
      template,
      templateLanguage,
    },
  };
}
