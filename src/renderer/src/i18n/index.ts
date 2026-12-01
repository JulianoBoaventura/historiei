import { useApp } from '../store/app';
import type { Locale } from '@shared/types';

/**
 * Internacionalização preparada para pt-BR (padrão), inglês e espanhol.
 * Nesta versão, navegação e textos comuns estão traduzidos; as telas ainda
 * usam pt-BR como texto-base (ver docs/KNOWN_ISSUES.md).
 */
const dict = {
  'pt-BR': {
    'nav.dashboard': 'Início',
    'nav.chat': 'Chat IA',
    'nav.stories': 'Histórias e roteiros',
    'nav.characters': 'Personagens e universo',
    'nav.styles': 'Estilos visuais',
    'nav.references': 'Vídeos de referência',
    'nav.skills': 'Biblioteca de skills',
    'nav.images': 'Imagens',
    'nav.audio': 'Áudio e narração',
    'nav.subtitles': 'Transcrição e legendas',
    'nav.editor': 'Editor de vídeo',
    'nav.library': 'Projetos e biblioteca',
    'nav.publish': 'Publicação',
    'nav.jobs': 'Tarefas',
    'nav.logs': 'Central de logs',
    'nav.health': 'Saúde do sistema',
    'nav.settings': 'Configurações',
    'nav.help': 'Ajuda',
    'common.save': 'Salvar',
    'common.cancel': 'Cancelar',
    'common.delete': 'Excluir',
    'common.create': 'Criar',
    'common.search': 'Buscar',
    'common.loading': 'Carregando…',
    'common.noProject': 'Selecione ou crie um projeto',
    'group.create': 'Criação',
    'group.produce': 'Produção',
    'group.manage': 'Gestão',
  },
  en: {
    'nav.dashboard': 'Home',
    'nav.chat': 'AI chat',
    'nav.stories': 'Stories & scripts',
    'nav.characters': 'Characters & world',
    'nav.styles': 'Visual styles',
    'nav.references': 'Reference videos',
    'nav.skills': 'Skills library',
    'nav.images': 'Images',
    'nav.audio': 'Audio & narration',
    'nav.subtitles': 'Transcription & captions',
    'nav.editor': 'Video editor',
    'nav.library': 'Projects & library',
    'nav.publish': 'Publishing',
    'nav.jobs': 'Tasks',
    'nav.logs': 'Log center',
    'nav.health': 'System health',
    'nav.settings': 'Settings',
    'nav.help': 'Help',
    'common.save': 'Save',
    'common.cancel': 'Cancel',
    'common.delete': 'Delete',
    'common.create': 'Create',
    'common.search': 'Search',
    'common.loading': 'Loading…',
    'common.noProject': 'Select or create a project',
    'group.create': 'Create',
    'group.produce': 'Produce',
    'group.manage': 'Manage',
  },
  es: {
    'nav.dashboard': 'Inicio',
    'nav.chat': 'Chat IA',
    'nav.stories': 'Historias y guiones',
    'nav.characters': 'Personajes y universo',
    'nav.styles': 'Estilos visuales',
    'nav.references': 'Videos de referencia',
    'nav.skills': 'Biblioteca de skills',
    'nav.images': 'Imágenes',
    'nav.audio': 'Audio y narración',
    'nav.subtitles': 'Transcripción y subtítulos',
    'nav.editor': 'Editor de video',
    'nav.library': 'Proyectos y biblioteca',
    'nav.publish': 'Publicación',
    'nav.jobs': 'Tareas',
    'nav.logs': 'Central de registros',
    'nav.health': 'Salud del sistema',
    'nav.settings': 'Configuración',
    'nav.help': 'Ayuda',
    'common.save': 'Guardar',
    'common.cancel': 'Cancelar',
    'common.delete': 'Eliminar',
    'common.create': 'Crear',
    'common.search': 'Buscar',
    'common.loading': 'Cargando…',
    'common.noProject': 'Selecciona o crea un proyecto',
    'group.create': 'Creación',
    'group.produce': 'Producción',
    'group.manage': 'Gestión',
  },
} as const;

export type TKey = keyof (typeof dict)['pt-BR'];

export function translate(locale: Locale, key: TKey): string {
  return (dict[locale] as Record<string, string>)[key] ?? dict['pt-BR'][key] ?? key;
}

export function useT(): (key: TKey) => string {
  const locale = useApp((s) => s.settings?.locale ?? 'pt-BR');
  return (key) => translate(locale, key);
}
