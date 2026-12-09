import { replaceTitle, replaceCharacters } from '../constants/titleConstrains'
import { fetchJsonWithFallback } from './fetchWithFallback';
import React from 'react';

const difficultyColors: Record<string, string> = {
  B: '#32cd32',
  N: '#0000ff',
  H: '#d4a800',
  A: '#ff0000',
  L: '#a855f7',
};

export const renderTitleWithDifficulty = (
  title: string,
  difficulty: string,
  suffix?: string
): React.ReactElement => {
  const color = difficultyColors[difficulty] || 'inherit';
  return React.createElement(
    React.Fragment,
    null,
    React.createElement(
      'span',
      {
        style: {
          color: '#fff',
          backgroundColor: color,
          fontWeight: 'bold',
          padding: '0 4px',
          borderRadius: '3px',
          marginRight: '4px',
          fontSize: '0.9em'
        }
      },
      difficulty
    ),
    ' ',
    title,
    suffix || null
  );
};

async function fetchReplaceMap(): Promise<Record<string, string>> {
  return await fetchJsonWithFallback<Record<string, string>>('https://chinimuruhi.github.io/IIDX-Data-Table/manual/replace-characters.json');
}

const remoteReplaceMap = await fetchReplaceMap();

export const normalizeTitle = (title: string): string => {
  for (const { from, to } of replaceTitle) {
    if(title === from) {
      title = to;
    }
  }
  for (const [from, to] of remoteReplaceMap['title']) {
    while (title.includes(from)) {
      title = title.replace(from, to);
    }
  }
  for (const { from, to } of replaceCharacters) {
    while (title.includes(from)) {
      title = title.replace(from, to);
    }
  }

  return title.split('').map(char => {
    const code = char.charCodeAt(0);
    return code > 127 ? '\\u' + code.toString(16).padStart(4, '0') : char;
  }).join('');
}

export const generateSearchText = (text: string) => {
  text = text.replace(/[Ａ-Ｚａ-ｚ０-９ａ-ｚＡ-Ｚ]/g, (s) =>
    String.fromCharCode(s.charCodeAt(0) - 0xfee0)
  );

  text = text.replace(/[ぁ-ん]/g, (s) =>
    String.fromCharCode(s.charCodeAt(0) + 0x60)
  );
  
  return text.toLowerCase();
};
