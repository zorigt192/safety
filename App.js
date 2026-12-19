import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';

const API_URL = 'https://YOUR-SITE.vercel.app/api/air';
const ONE_HOUR_MS = 60 * 60 * 1000;

function getAqiColor(aqi) {
  const n = Number(aqi);
  if (!Number.isFinite(n)) return '#64748B';
  if (n <= 50) return '#00E400';
  if (n <= 100) return '#FFDE33';
  if (n <= 150) return '#FF7E00';
  if (n <= 200) return '#FF0000';
  if (n <= 300) return '#8F3F97';
  return '#7E0023';
}

function getAqiTextColor(aqi) {
  const n = Number(aqi);
  if (!Number.isFinite(n)) return '#F8FAFC';
  if (n <= 150) return '#080F20';
  return '#FFFFFF';
}

function formatTimeHHMM(isoString) {
  if (!isoString) return '--:--';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '--:--';
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function isDataStale(isoString) {
  if (!isoString) return false;
  const ms = Date.parse(isoString);
  if (Number.isNaN(ms)) return false;
  return Date.now() - ms > ONE_HOUR_MS;
}

function getAdviceList(aqi) {
  const n = Number(aqi);
  if (!Number.isFinite(n) || n <= 50) {
    return [
      'Гадаа салхилж, алхалт дасгал хийхэд тохиромжтой.',
      'Цонхоо нээж гэр, ажлын өрөөгөө агааржуулаарай.',
      'Утаагүй цэвэр агаараар чөлөөтэй амьсгалж болно.',
    ];
  }
  if (n <= 100) {
    return [
      'Ихэнх хүмүүст хэвийн ч эмзэг бүлгийн хүмүүс ачааллаа хянаарай.',
      'Салхитай, цэлмэг үеэр өрөөгөө богино хугацаанд агааржуул.',
      'Удаан хугацаагаар хүнд дасгал хийхдээ биеийн байдлаа ажиглаарай.',
    ];
  }
  if (n <= 150) {
    return [
      'Хүүхэд, ахмад настан, мэдрэг бүлгийнхэн гадаа удаан бүү бай.',
      'Гадагш гарахдаа шүүлтүүртэй амны хаалт зүүхийг зөвлөе.',
      'Утаа ихтэй цагаар цонхоо хаалттай байлгаарай.',
    ];
  }
  return [
    'Гадагш гарахдаа N95 / FFP2 амны хаалт заавал зүүгээрэй.',
    'Гадаа удаан бүү бай, биеийн хүчний ачааллаас зайлсхий.',
    'Цонхоо сайтар хааж, боломжтой бол агаар цэвэршүүлэгч ажиллуул.',
  ];
}

function resolveTopStations(payload) {
  if (
    Array.isArray(payload.cleanest3) &&
    payload.cleanest3.length > 0 &&
    Array.isArray(payload.dirtiest3) &&
    payload.dirtiest3.length > 0
  ) {
    return {
      cleanest: payload.cleanest3.slice(0, 3),
      dirtiest: payload.dirtiest3.slice(0, 3),
    };
  }

  const list = Array.isArray(payload.stations)
    ? payload.stations.filter(
        (s) => s && Number.isFinite(Number(s.aqi))
      )
    : [];
  const sortedAsc = [...list].sort((a, b) => Number(a.aqi) - Number(b.aqi));
  const sortedDesc = [...sortedAsc].reverse();

  return {
    cleanest: sortedAsc.slice(0, 3),
    dirtiest: sortedDesc.slice(0, 3),
  };
}

export default function App() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(false);

    try {
      const response = await fetch(API_URL, {
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        throw new Error('Request failed');
      }
      const json = await response.json();
      if (!json || typeof json !== 'object') {
        throw new Error('Invalid JSON');
      }
      setData(json);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch(API_URL, { headers: { Accept: 'application/json' } })
      .then((response) => {
        if (!response.ok) throw new Error('Request failed');
        return response.json();
      })
      .then((json) => {
        if (!active) return;
        if (!json || typeof json !== 'object') throw new Error('Invalid JSON');
        setData(json);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRefresh = useCallback(() => {
    loadData(true);
  }, [loadData]);

  if (loading && !data) {
    return (
      <View style={styles.centerScreen}>
        <StatusBar style="light" />
        <ActivityIndicator size="large" color="#38BDF8" />
        <Text style={styles.loadingText}>Мэдээлэл ачаалж байна...</Text>
      </View>
    );
  }

  const avgAqi = data ? data.avgAqi : null;
  const levelText = data && data.level ? String(data.level) : 'Тодорхойгүй';
  const cardBg = getAqiColor(avgAqi);
  const cardFg = getAqiTextColor(avgAqi);
  const stale = data ? isDataStale(data.updatedAt) : false;
  const { cleanest, dirtiest } = data
    ? resolveTopStations(data)
    : { cleanest: [], dirtiest: [] };
  const adviceList = getAdviceList(avgAqi);

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor="#38BDF8"
            colors={['#38BDF8']}
          />
        }
      >
        <Text style={styles.headerTitle}>Агаарын чанар</Text>

        {error && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>
              Мэдээлэл ирсэнгүй, доош татаж дахин оролдоно уу
            </Text>
          </View>
        )}

        {stale && (
          <View style={styles.staleBox}>
            <Text style={styles.staleText}>Мэдээлэл хуучирсан</Text>
          </View>
        )}

        {data && (
          <>
            <View style={[styles.heroCard, { backgroundColor: cardBg }]}>
              <Text style={[styles.heroLabel, { color: cardFg }]}>
                Дундаж AQI
              </Text>
              <Text style={[styles.heroAqi, { color: cardFg }]}>
                {avgAqi !== null && avgAqi !== undefined ? String(avgAqi) : '—'}
              </Text>
              <Text style={[styles.heroLevel, { color: cardFg }]}>
                {levelText}
              </Text>
              <Text style={[styles.heroUpdated, { color: cardFg }]}>
                Шинэчилсэн: {formatTimeHHMM(data.updatedAt)}
              </Text>
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Хамгийн цэвэр 3 станц</Text>
              {cleanest.length === 0 ? (
                <Text style={styles.emptyText}>Станцын мэдээлэл байхгүй</Text>
              ) : (
                cleanest.map((station, idx) => (
                  <View
                    key={`clean-${station.uid ?? idx}`}
                    style={[
                      styles.stationRow,
                      idx > 0 && styles.stationRowDivider,
                    ]}
                  >
                    <Text style={styles.stationName} numberOfLines={1}>
                      {station.name || 'Тодорхойгүй станц'}
                    </Text>
                    <View
                      style={[
                        styles.aqiCircle,
                        { backgroundColor: getAqiColor(station.aqi) },
                      ]}
                    >
                      <Text
                        style={[
                          styles.aqiCircleText,
                          { color: getAqiTextColor(station.aqi) },
                        ]}
                      >
                        {String(station.aqi)}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Хамгийн бохир 3 станц</Text>
              {dirtiest.length === 0 ? (
                <Text style={styles.emptyText}>Станцын мэдээлэл байхгүй</Text>
              ) : (
                dirtiest.map((station, idx) => (
                  <View
                    key={`dirty-${station.uid ?? idx}`}
                    style={[
                      styles.stationRow,
                      idx > 0 && styles.stationRowDivider,
                    ]}
                  >
                    <Text style={styles.stationName} numberOfLines={1}>
                      {station.name || 'Тодорхойгүй станц'}
                    </Text>
                    <View
                      style={[
                        styles.aqiCircle,
                        { backgroundColor: getAqiColor(station.aqi) },
                      ]}
                    >
                      <Text
                        style={[
                          styles.aqiCircleText,
                          { color: getAqiTextColor(station.aqi) },
                        ]}
                      >
                        {String(station.aqi)}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Зөвлөгөө</Text>
              {adviceList.map((tip, idx) => (
                <Text
                  key={`tip-${idx}`}
                  style={[styles.adviceItem, idx > 0 && styles.adviceGap]}
                >
                  {idx + 1}. {tip}
                </Text>
              ))}
            </View>
          </>
        )}

        <TouchableOpacity
          style={styles.refreshButton}
          onPress={handleRefresh}
          disabled={refreshing}
          activeOpacity={0.8}
        >
          <Text style={styles.refreshButtonText}>
            {refreshing ? 'Шинэчилж байна...' : 'Шинэчлэх'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#080F20',
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingTop: 60,
    paddingHorizontal: 18,
    paddingBottom: 40,
  },
  centerScreen: {
    flex: 1,
    backgroundColor: '#080F20',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 60,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 15,
    color: '#94A3B8',
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#F8FAFC',
    marginBottom: 14,
  },
  errorBox: {
    backgroundColor: '#7F1D1D',
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
  },
  errorText: {
    color: '#FEE2E2',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  staleBox: {
    backgroundColor: '#78350F',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  staleText: {
    color: '#FEF3C7',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  heroCard: {
    borderRadius: 22,
    paddingVertical: 28,
    paddingHorizontal: 20,
    alignItems: 'center',
    marginBottom: 16,
  },
  heroLabel: {
    fontSize: 14,
    fontWeight: '600',
    opacity: 0.9,
  },
  heroAqi: {
    fontSize: 88,
    lineHeight: 96,
    fontWeight: '800',
    marginVertical: 4,
  },
  heroLevel: {
    fontSize: 22,
    fontWeight: '700',
  },
  heroUpdated: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: '600',
    opacity: 0.88,
  },
  sectionCard: {
    backgroundColor: '#142039',
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#233354',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#F8FAFC',
    marginBottom: 12,
  },
  stationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  stationRowDivider: {
    borderTopWidth: 1,
    borderTopColor: '#233354',
  },
  stationName: {
    flex: 1,
    fontSize: 15,
    color: '#E2E8F0',
    marginRight: 12,
  },
  aqiCircle: {
    minWidth: 44,
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aqiCircleText: {
    fontSize: 15,
    fontWeight: '800',
  },
  emptyText: {
    fontSize: 14,
    color: '#94A3B8',
  },
  adviceItem: {
    fontSize: 15,
    lineHeight: 22,
    color: '#E2E8F0',
  },
  adviceGap: {
    marginTop: 8,
  },
  refreshButton: {
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  refreshButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
