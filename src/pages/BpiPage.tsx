import { useState, useEffect, useMemo } from 'react';
import {
  Box,
  Typography,
  Grid,
  Paper,
  ToggleButtonGroup,
  ToggleButton,
  CircularProgress,
  Backdrop,
  LinearProgress,
  Container
} from '@mui/material';
import { useAppContext } from '../context/AppContext';
import FilterPanel from '../components/FilterPanel';
import { resolveVersionByIndex, calculateBpi } from '../utils/bpiUtils';
import { calculateBpim2, calculateTotalBpim2 } from '../utils/bpim2Utils';
import { convertDataToIdDiffKey } from '../utils/scoreDataUtils';
import { getPercentage, getDetailGrade, getGrade } from '../utils/gradeUtils';
import { isMatchSong } from '../utils/filterUtils';
import { bpiGapColor, scoreColorMap } from '../constants/colorConstrains';
import { Page, PageHeader } from '../components/Page';
import SectionCard from '../components/SectionCard';
import { fetchJsonWithFallback, fetchGzipJsonWithFallback } from '../utils/fetchWithFallback';
import { renderTitleWithDifficulty } from '../utils/titleUtils';
import { difficultyKey } from '../constants/difficultyConstrains';
import { notesOverride } from '../constants/chartInfoConstrains';

// BpiPageコンポーネント
const BpiPage = () => {
  const { mode, filters, setFilters } = useAppContext();
  const [gradeType, setGradeType] = useState<'aaa_bpi' | 'max_minus_bpi'>('aaa_bpi');
  const [level, setLevel] = useState<11 | 12>(12);
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('asc');
  const [songs, setSongs] = useState<any[]>([]);
  const [titleMap, setTitleMap] = useState<{ [key: string]: string }>({});
  const [clearData, setClearData] = useState<{ [key: string]: number }>({});
  const [scoreData, setScoreData] = useState<{ [key: string]: number }>({});
  const [unlockedData, setUnlockedData] = useState<{ [key: string]: boolean }>({});
  const [konamiInfInfo, setKonamiInfInfo] = useState<any>({});
  const [chartInfo, setChartInfo] = useState<any>({});
  const [songInfo, setSongInfo] = useState<any>({});
  const [loading, setLoading] = useState(true);
  const [bpiVersion, setBpiVersion] = useState<string>('');
  const [isBpim2Mode, setIsBpim2Mode] = useState(false);


  // データ取得
  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const bpiVersionIndex = parseInt(localStorage.getItem('bpiVersion') ?? '-1');
        const bpim2 = bpiVersionIndex === -1;
        setIsBpim2Mode(bpim2);

        const listUrl = bpim2
          ? 'https://chinimuruhi.github.io/IIDX-Data-Table/bpim2/sp_list.json'  // BPIM2はSP専用
          : `https://chinimuruhi.github.io/IIDX-Data-Table/bpi/${await resolveVersionByIndex(bpiVersionIndex)}/${mode.toLowerCase()}_list.json`;

        if (!bpim2) {
          const bpiVersionRes = await resolveVersionByIndex(bpiVersionIndex);
          setBpiVersion(bpiVersionRes);
        }

        const [
          songsRes,
          titleRes,
          konamiInfInfoRes,
          chartJson,
          songInfoJson
        ] = await Promise.all([
          fetchJsonWithFallback<any[]>(listUrl),
          fetchJsonWithFallback<{ [key: string]: string }>('https://chinimuruhi.github.io/IIDX-Data-Table/textage/title.json'),
          fetchJsonWithFallback<any>('https://chinimuruhi.github.io/IIDX-Data-Table/konami/song_to_label.json'),
          fetchGzipJsonWithFallback<any>('https://chinimuruhi.github.io/IIDX-Data-Table/textage/chart-info.json.gz'),
          fetchGzipJsonWithFallback<any>('https://chinimuruhi.github.io/IIDX-Data-Table/textage/song-info.json.gz')
        ]);

        setSongs(songsRes);
        setTitleMap(titleRes);
        setKonamiInfInfo(konamiInfInfoRes);
        setChartInfo(chartJson);
        setSongInfo(songInfoJson);

        const local = JSON.parse(localStorage.getItem('data') || '{}');
        const { score, clear, unlocked } = convertDataToIdDiffKey(local, mode);
        setClearData(clear);
        setScoreData(score);
        setUnlockedData(unlocked);
      } catch (error) {
        console.error("Error fetching data:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [mode]);

  const getGap = (type: string, notes: number, score: number) => {
    return type === 'aaa_bpi' ? (notes * 2 * 8 / 9) - score : (notes * 2 * 17 / 18) - score;
  };

  // BPIを10刻みのセクションでグループ化
  const groupByBpiRange = (songs: any[], order: 'desc' | 'asc') => {
    const sections: { [key: string]: any[] } = {};

    songs.forEach((song) => {
      const bpi = song[gradeType];
      const range = Math.floor(bpi / 10) * 10; // 10の幅で区切る

      if (!sections[range]) {
        sections[range] = [];
      }
      sections[range].push(song);
    });

    // セクション内でソート
    Object.keys(sections).forEach((range) => {
      sections[range] = sections[range].sort((a, b) =>
        order === 'desc' ? b[gradeType] - a[gradeType] : a[gradeType] - b[gradeType]
      );
    });

    // BPI範囲をソート
    const sortedRanges = Object.keys(sections).sort((a, b) =>
      order === 'desc' ? parseInt(b) - parseInt(a) : parseInt(a) - parseInt(b)
    );

    return { sortedRanges, sections };
  };

  // フィルターの処理
  const filteredSongs = useMemo(() => {
    return songs
      .filter((song) => song.level === level)
      .filter((song) => {
        const key = `${song.id}_${song.difficulty}`;
        const lamp = clearData[key] ?? 0;
        const konami = konamiInfInfo[song.id] || {};
        const chart = chartInfo[song.id] || {};
        const unlocked = unlockedData[key] ?? false;
        const version = songInfo[song.id]?.version;
        const label = konamiInfInfo[song.id]?.label;

        return isMatchSong(filters, lamp, mode, song.difficulty, konami, chart, unlocked, version, label);
      })
      .map((song) => {
        const key = `${song.id}_${song.difficulty}`;
        const score = scoreData[key] ?? 0;

        // textageのノーツ数を優先（bpim2データのノーツ数は誤りがある場合があるため）
        // BPIM2はnotes依存の正規化式があるため定義データのノーツ数を使用
        const diffIndex = difficultyKey.indexOf(song.difficulty);
        const c = chartInfo[song.id];
        const chartNotes = c?.notes?.[mode.toLowerCase()]?.[diffIndex] ?? 0;
        const notes = isBpim2Mode
          ? (song.notes ?? 0)
          : (chartNotes > 0 ? chartNotes : (notesOverride[`${song.id}_${song.difficulty}`] ?? song.notes ?? 0));

        const gap = getGap(gradeType, notes, score);
        const bpi = isBpim2Mode
          ? (calculateBpim2(song, score) ?? 0)
          : calculateBpi(song.wr ?? 0, song.avg ?? 0, notes, score, song.coef ?? 1.175);
        const aaaScore = Math.floor(notes * 2 * 8 / 9);
        const maxMinusScore = Math.floor(notes * 2 * 17 / 18);
        const aaa_bpi = isBpim2Mode
          ? (calculateBpim2(song, aaaScore) ?? song.aaa_bpi)
          : (calculateBpi(song.wr ?? 0, song.avg ?? 0, notes, aaaScore, song.coef ?? 1.175) ?? song.aaa_bpi);
        const max_minus_bpi = isBpim2Mode
          ? (calculateBpim2(song, maxMinusScore) ?? song.max_minus_bpi)
          : (calculateBpi(song.wr ?? 0, song.avg ?? 0, notes, maxMinusScore, song.coef ?? 1.175) ?? song.max_minus_bpi);
        const percentage = getPercentage(score, notes);
        const bpm = song.bpm;

        return {
          ...song,
          gap,
          bpi: bpi ?? 0,
          aaa_bpi,
          max_minus_bpi,
          percentage: percentage ?? 0,
          grade: getGrade(percentage),
          detailGrade: getDetailGrade(score, notes),
          bpm,
          score,
        };
      })
      .sort((a, b) => b[gradeType] - a[gradeType]);
  }, [songs, scoreData, level, gradeType, filters, konamiInfInfo, chartInfo]);

  const { sortedRanges, sections } = useMemo(() => {
    return groupByBpiRange(filteredSongs, sortOrder);
  }, [filteredSongs, sortOrder]);

  const totalBpim2 = useMemo(() => {
    if (!isBpim2Mode) return null;
    const withScore = songs.map((song) => {
      const score = scoreData[`${song.id}_${song.difficulty}`] ?? 0;
      return { chart: song, score: score <= (song.notes ?? 0) * 2 ? score : 0 };
    });
    const played = withScore.filter(({ score }) => score > 0);
    const scope = withScore.filter(({ chart }) => chart.level === level);
    return calculateTotalBpim2(scope, played) ?? -15;
  }, [isBpim2Mode, songs, scoreData, level]);

  // 各グレードの達成率を計算する関数（難易度ごとに計算）
  const totalCount = filteredSongs.length;
  const achievementRates = useMemo(() => {
    const gradeCounts: Record<string, number> = { "A": 0, "AA": 0, "AAA": 0, "MAX-": 0 };

    filteredSongs.forEach((song) => {
      const key = `${song.id}_${song.difficulty}`;
      const score = scoreData[key] ?? 0;
      const percentage = getPercentage(score, song.notes);

      if (percentage >= 8 / 9) gradeCounts["AAA"]++;
      if (percentage >= 7 / 9) gradeCounts["AA"]++;
      if (percentage >= 6 / 9) gradeCounts["A"]++;
      if (percentage >= 17 / 18) gradeCounts["MAX-"]++;
    });

    return gradeCounts;
  }, [filteredSongs, scoreData]);

  const getTitleFontSize = (text: string) => {
    const len = text.length;
    if (len >= 25) return { xs: 8, sm: 13, md: 13 };
    if (len >= 15) return { xs: 10, sm: 14, md: 14 };
    return { xs: 12, sm: 14, md: 14 };
  };

  const metaTextSx = {
    fontSize: { xs: 10, sm: 12, md: 12 },
    lineHeight: 1.3,
    color: 'text.secondary',
  } as const;

  return (
    <Page>
      <PageHeader compact title="Beat Power Indicator(BPI)" />
      <SectionCard>
        <Container maxWidth="xl" sx={{ mt: 4 }}>
          <Backdrop open={loading} sx={{ zIndex: 9999, color: '#fff' }}>
            <CircularProgress color="inherit" />
          </Backdrop>

          {isBpim2Mode && totalBpim2 !== null && (
            <Typography variant="h6" gutterBottom>
              {`総合BPI(☆${level}): ${totalBpim2.toFixed(2)}`}
            </Typography>
          )}
          <Typography variant="body2" sx={{ mb: 2 }}>
            {isBpim2Mode
              ? 'BPIM2の定義データ・算出式(BPI V2)を使用しています。設定より定義データを変更できます。'
              : `現在の定義データは Ver.${bpiVersion} です。設定より定義データを選択できます。`}
          </Typography>

          {/* 達成率の表示 */}
          {Object.keys(achievementRates)
            .map((grade) => (
              <Box key={grade} sx={{ mb: 1 }}>
                <Typography variant="body1">
                  {grade}達成率: {totalCount > 0
                    ? `${((achievementRates[grade] / totalCount) * 100).toFixed(1)}% (${achievementRates[grade]}/${totalCount})`
                    : '0.0% (0/0)'}
                </Typography>
                <LinearProgress
                  variant="determinate"
                  value={totalCount > 0 ? (achievementRates[grade] / totalCount) * 100 : 0}
                  sx={{
                    backgroundColor: '#eee',
                    '& .MuiLinearProgress-bar': {
                      backgroundColor: scoreColorMap[grade],
                    },
                  }}
                />
              </Box>
            ))}


          <FilterPanel filters={filters} onChange={setFilters} showLevelFilter={false} />

          <Box
            sx={{
              my: 2,
              display: 'flex',
              gap: 1,
              overflowX: 'auto',          // ← はみ出したら横スクロール
              px: 1,
              pb: 0.5,
              WebkitOverflowScrolling: 'touch',
              '&::-webkit-scrollbar': { display: 'none' }, // モバイルでスクロールバー非表示（任意）
            }}
          >
            <ToggleButtonGroup
              value={level}
              exclusive
              onChange={(e, v) => v && setLevel(v)}
              size="small"
              sx={{
                flexWrap: 'nowrap',
                '& .MuiToggleButton-root': {
                  px: { xs: 1.25, sm: 1.5 },
                  py: { xs: 0.5, sm: 0.75 },
                  fontSize: { xs: 12, sm: 13 },
                  whiteSpace: 'nowrap',
                },
              }}
            >
              <ToggleButton value={12}>☆12</ToggleButton>
              <ToggleButton value={11}>☆11</ToggleButton>
            </ToggleButtonGroup>

            <ToggleButtonGroup
              value={gradeType}
              exclusive
              onChange={(e, v) => v && setGradeType(v)}
              size="small"
              sx={{
                flexWrap: 'nowrap',
                '& .MuiToggleButton-root': {
                  px: { xs: 1.25, sm: 1.5 },
                  py: { xs: 0.5, sm: 0.75 },
                  fontSize: { xs: 12, sm: 13 },
                  whiteSpace: 'nowrap',
                },
              }}
            >
              <ToggleButton value="aaa_bpi">
                <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}>AAA</Box>
                <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>AAA難易度表</Box>
              </ToggleButton>
              <ToggleButton value="max_minus_bpi">
                <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}>MAX-</Box>
                <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>MAX-難易度表</Box>
              </ToggleButton>
            </ToggleButtonGroup>

            <ToggleButtonGroup
              value={sortOrder}
              exclusive
              onChange={(e, v) => v && setSortOrder(v)}
              size="small"
              sx={{
                flexWrap: 'nowrap',
                '& .MuiToggleButton-root': {
                  px: { xs: 1.25, sm: 1.5 },
                  py: { xs: 0.5, sm: 0.75 },
                  fontSize: { xs: 12, sm: 13 },
                  whiteSpace: 'nowrap',
                },
              }}
            >
              <ToggleButton value="asc">昇順</ToggleButton>
              <ToggleButton value="desc">降順</ToggleButton>
            </ToggleButtonGroup>
          </Box>

          {/* BPIセクションを表示 */}
          {sortedRanges.map((range) => (
            <Box key={range} sx={{ my: 2 }}>
              <Typography
                variant="h6"
                sx={{
                  fontSize: { xs: 15, sm: 18, md: 20 }, 
                  lineHeight: 1.25,
                  fontWeight: 800,
                  letterSpacing: .2,
                  mb: 1,
                }}
              >
                {gradeType === 'aaa_bpi' ? 'AAA難易度' : 'MAX-難易度'}{' '}
                <Box component="span" sx={{ display: 'inline' }}>
                  BPI{range}〜{parseInt(range, 10) + 10}
                </Box>
              </Typography>

              {/* xs=3カラム、sm/md=12カラム */}
              <Grid
                container
                spacing={{ xs: 1, sm: 2 }}
                columns={{ xs: 3, sm: 12, md: 12 }}
              >
                {sections[range].map((song) => {
                  const key = `${song.id}_${song.difficulty}`;
                  const title = titleMap[song.id];
                  const displayTitle = `${title}[${song.difficulty}]`;

                  // BPI差分 = 現在のBPI - 目標BPI（その曲の難易度表BPI）
                  const bpiDiff = song.bpi - song[gradeType];
                  const bg = song.score === 0 ? '#FFFFFF' : bpiGapColor(bpiDiff);

                  return (
                    <Grid item xs={1} sm={4} md={2} key={key} sx={{ minWidth: 0 }}>
                      <Paper elevation={3} sx={{ p: { xs: 1, sm: 1.2 }, height: '100%', backgroundColor: bg }}>
                        <Typography
                          variant="body2"
                          fontWeight="bold"
                          sx={{
                            fontSize: getTitleFontSize(displayTitle),
                            whiteSpace: 'normal',
                            overflowWrap: 'anywhere',
                            wordBreak: 'break-word',
                            lineHeight: 1.35,
                          }}
                        >
                          {renderTitleWithDifficulty(title, song.difficulty)}
                        </Typography>

                        <Typography variant="caption" display="block" sx={metaTextSx}>
                          BPI: {song.bpi} / {song[gradeType].toFixed(2)}
                        </Typography>
                        <Typography variant="caption" display="block" sx={metaTextSx}>
                          {song.grade} ({song.detailGrade})
                        </Typography>
                        <Typography variant="caption" display="block" sx={metaTextSx}>
                          {song.score} ({(song.percentage * 100).toFixed(1)}%)
                        </Typography>
                      </Paper>
                    </Grid>
                  );
                })}
              </Grid>
            </Box>
          ))}

        </Container>
      </SectionCard>
    </Page>
  );
};

export default BpiPage;
