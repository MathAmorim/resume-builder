import { create } from 'zustand';
import { AutosaveController } from '../lib/autosave';
import { generateId } from '../lib/id';
import {
  ResumeData,
  HeaderData,
  PersonalData,
  GoalData,
  EducationItem,
  CourseItem,
  ExperienceItem,
  LanguageItem,
  ResumeTemplate,
  TemplateLanguage,
  DEFAULT_PHOTO,
} from '../types/resume';

interface ResumeState {
  data: ResumeData;
  updateHeader: (header: Partial<HeaderData>) => void;
  updatePersonal: (personal: Partial<PersonalData>) => void;
  updateGoals: (goals: Partial<GoalData>) => void;
  updateSummary: (summary: string) => void;
  
  // Education
  addEducation: (item: Omit<EducationItem, 'id'>) => void;
  updateEducation: (id: string, item: Partial<EducationItem>) => void;
  deleteEducation: (id: string) => void;
  
  // Courses
  addCourse: (item: Omit<CourseItem, 'id'>) => void;
  updateCourse: (id: string, item: Partial<CourseItem>) => void;
  deleteCourse: (id: string) => void;
  
  // Experiences
  addExperience: (item: Omit<ExperienceItem, 'id'>) => void;
  updateExperience: (id: string, item: Partial<ExperienceItem>) => void;
  deleteExperience: (id: string) => void;
  
  // Languages
  addLanguage: (item: Omit<LanguageItem, 'id'>) => void;
  updateLanguage: (id: string, item: Partial<LanguageItem>) => void;
  deleteLanguage: (id: string) => void;
  
  // Skills
  addSkill: (skill: string) => void;
  removeSkill: (skill: string) => void;
  setSkills: (skills: string[]) => void;
  setResumeData: (data: ResumeData) => void;
  setTemplate: (template: ResumeTemplate) => void;
  setTemplateLanguage: (lang: TemplateLanguage) => void;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  saveError: string | null;
  dataVersion: number;
  scheduleSave: () => void;
  flushPendingSave: (keepalive?: boolean) => Promise<void>;
  retrySave: () => Promise<void>;
  resetForLogout: () => void;
  saveToServer: () => Promise<void>;
}

const initialMockData: ResumeData = {
  header: {
    photo: DEFAULT_PHOTO,
    name: '',
    email: '',
    currentRole: '',
  },
  personal: {
    age: 0,
    gender: '',
    lastUpdated: '',
    neighborhood: '',
    cityState: '',
    phone: '',
  },
  goals: {
    targetRoles: [],
    salaryMin: '',
    salaryDesired: '',
    period: '',
    hideSalaryOnPDF: false,
  },
  summary: '',
  education: [],
  courses: [],
  experiences: [],
  languages: [],
  skills: [],
  template: 'classic',
  templateLanguage: 'pt',
};

export const useResumeStore = create<ResumeState>()((set) => ({
  data: initialMockData,
  
  updateHeader: (header) =>
    set((state) => ({
      data: {
        ...state.data,
        header: { ...state.data.header, ...header },
      },
    })),

  updatePersonal: (personal) =>
    set((state) => ({
      data: {
        ...state.data,
        personal: { ...state.data.personal, ...personal },
      },
    })),

  updateGoals: (goals) =>
    set((state) => ({
      data: {
        ...state.data,
        goals: { ...state.data.goals, ...goals },
      },
    })),

  updateSummary: (summary) =>
    set((state) => ({
      data: {
        ...state.data,
        summary,
      },
    })),

  // Education
  addEducation: (item) =>
    set((state) => ({
      data: {
        ...state.data,
        education: [
          ...state.data.education,
          { ...item, id: generateId('edu') },
        ],
      },
    })),

  updateEducation: (id, item) =>
    set((state) => ({
      data: {
        ...state.data,
        education: state.data.education.map((edu) =>
          edu.id === id ? { ...edu, ...item } : edu
        ),
      },
    })),

  deleteEducation: (id) =>
    set((state) => ({
      data: {
        ...state.data,
        education: state.data.education.filter((edu) => edu.id !== id),
      },
    })),

  // Courses
  addCourse: (item) =>
    set((state) => ({
      data: {
        ...state.data,
        courses: [
          ...state.data.courses,
          { ...item, id: generateId('course') },
        ],
      },
    })),

  updateCourse: (id, item) =>
    set((state) => ({
      data: {
        ...state.data,
        courses: state.data.courses.map((c) =>
          c.id === id ? { ...c, ...item } : c
        ),
      },
    })),

  deleteCourse: (id) =>
    set((state) => ({
      data: {
        ...state.data,
        courses: state.data.courses.filter((c) => c.id !== id),
      },
    })),

  // Experiences
  addExperience: (item) =>
    set((state) => ({
      data: {
        ...state.data,
        experiences: [
          ...state.data.experiences,
          { ...item, id: generateId('exp') },
        ],
      },
    })),

  updateExperience: (id, item) =>
    set((state) => ({
      data: {
        ...state.data,
        experiences: state.data.experiences.map((exp) =>
          exp.id === id ? { ...exp, ...item } : exp
        ),
      },
    })),

  deleteExperience: (id) =>
    set((state) => ({
      data: {
        ...state.data,
        experiences: state.data.experiences.filter((exp) => exp.id !== id),
      },
    })),

  // Languages
  addLanguage: (item) =>
    set((state) => ({
      data: {
        ...state.data,
        languages: [
          ...state.data.languages,
          { ...item, id: generateId('lang') },
        ],
      },
    })),

  updateLanguage: (id, item) =>
    set((state) => ({
      data: {
        ...state.data,
        languages: state.data.languages.map((lang) =>
          lang.id === id ? { ...lang, ...item } : lang
        ),
      },
    })),

  deleteLanguage: (id) =>
    set((state) => ({
      data: {
        ...state.data,
        languages: state.data.languages.filter((lang) => lang.id !== id),
      },
    })),

  // Skills
  addSkill: (skill) =>
    set((state) => {
      const trimmed = skill.trim();
      if (!trimmed || state.data.skills.includes(trimmed)) return state;
      return {
        data: {
          ...state.data,
          skills: [...state.data.skills, trimmed],
        },
      };
    }),

  removeSkill: (skill) =>
    set((state) => ({
      data: {
        ...state.data,
        skills: state.data.skills.filter((s) => s !== skill),
      },
    })),

  setSkills: (skills) =>
    set((state) => ({
      data: {
        ...state.data,
        skills,
      },
    })),

  setResumeData: (data) =>
    set(() => ({
      data: {
        ...data,
        template: data.template || 'classic',
        templateLanguage: data.templateLanguage || 'pt',
      },
      saveStatus: 'idle',
      saveError: null,
    })),

  setTemplate: (template) =>
    set((state) => ({
      data: {
        ...state.data,
        template,
      },
      dataVersion: state.dataVersion + 1,
    })),

  setTemplateLanguage: (templateLanguage) =>
    set((state) => ({
      data: {
        ...state.data,
        templateLanguage,
      },
      dataVersion: state.dataVersion + 1,
    })),

  saveStatus: 'idle',
  saveError: null,
  dataVersion: 0,

  scheduleSave: () => {
    autosaveController.schedule(useResumeStore.getState().data);
  },

  flushPendingSave: async (keepalive = false) => {
    await autosaveController.flush(keepalive);
  },

  retrySave: async () => {
    await autosaveController.retry();
  },

  resetForLogout: () => {
    autosaveController.cancelAndReset();
    set({
      data: initialMockData,
      saveStatus: 'idle',
      saveError: null,
      dataVersion: 0,
    });
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem('resume-builder-storage');
      } catch {
        // Ignora indisponibilidade de localStorage
      }
      try {
        for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
          const key = window.sessionStorage.key(i);
          if (key && key.startsWith('resume-builder-byok:')) {
            window.sessionStorage.removeItem(key);
          }
        }
      } catch {
        // Ignora indisponibilidade de sessionStorage
      }
    }
  },

  saveToServer: async () => {
    autosaveController.schedule(useResumeStore.getState().data);
    await autosaveController.flush(false);
  },
}));

export function hasPendingResumeSave(): boolean {
  return autosaveController.hasPendingWork();
}

const autosaveController = new AutosaveController<ResumeData>({
  debounceMs: 600,
  saveFn: async (snapshot, options) => {
    const body = JSON.stringify(snapshot);
    const useKeepalive = Boolean(options?.keepalive) && body.length <= 60_000;
    const res = await fetch('/api/resume', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: useKeepalive ? undefined : options?.signal,
      keepalive: useKeepalive,
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      throw new Error(errBody?.error || 'Erro ao salvar no servidor');
    }
  },
  onStatusChange: (saveStatus, saveError) => {
    useResumeStore.setState({ saveStatus, saveError });
  },
});
