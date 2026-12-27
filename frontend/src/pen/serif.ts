import { Platform } from 'react-native';

/** Reading face: a serif for long-form text. Its own file, so screens outside Pen can use it without Pen's Markdown reader. */
export const serif = Platform.select({ web: 'Georgia, "Noto Serif", "Times New Roman", serif', ios: 'Georgia', default: 'serif' }) as string;
