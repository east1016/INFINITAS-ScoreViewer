import { useEffect, useState } from 'react';
import { fetchJsonWithFallback } from './fetchWithFallback';

const TITLE_MAP_URL = {
  ac: 'https://chinimuruhi.github.io/IIDX-Data-Table/textage/reverse-normalized-title.json',
  inf: 'https://chinimuruhi.github.io/IIDX-Data-Table/textage/reverse-normalized-title_inf.json',
} as const;

type TitleMap = Record<string, number>;

const titleMapCache: Partial<Record<keyof typeof TITLE_MAP_URL, Promise<TitleMap>>> = {};

export function fetchNormalizedTitleMap(isInf: boolean): Promise<TitleMap> {
  const key = isInf ? 'inf' : 'ac';
  if (!titleMapCache[key]) {
    titleMapCache[key] = fetchJsonWithFallback<TitleMap>(TITLE_MAP_URL[key]);
    titleMapCache[key]!.catch(() => { delete titleMapCache[key]; });
  }
  return titleMapCache[key]!;
}

let infChartIdsPromise: Promise<Set<number>> | null = null;

export function fetchInfChartIds(): Promise<Set<number>> {
  if (!infChartIdsPromise) {
    infChartIdsPromise = Promise.all([fetchNormalizedTitleMap(false), fetchNormalizedTitleMap(true)])
      .then(([acMap, infMap]) => {
        const ids = new Set<number>();
        for (const [title, infId] of Object.entries(infMap)) {
          if (acMap[title] !== undefined && acMap[title] !== infId) ids.add(Number(infId));
        }
        return ids;
      });
    infChartIdsPromise.catch(() => { infChartIdsPromise = null; });
  }
  return infChartIdsPromise;
}

export function useInfChartIds(): Set<number> {
  const [ids, setIds] = useState<Set<number>>(() => new Set());
  useEffect(() => {
    let active = true;
    fetchInfChartIds().then((s) => { if (active) setIds(s); }).catch(() => {});
    return () => { active = false; };
  }, []);
  return ids;
}
