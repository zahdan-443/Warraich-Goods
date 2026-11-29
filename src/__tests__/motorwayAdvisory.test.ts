import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  parseMetarObservation,
  parseMetarFeed,
  findNearestPakistanMetarStation,
  parseGeoNewsMotorwayRss
} from '../utils/motorwayAdvisory';
import { decodeWeatherAndMotorway } from '../utils/dailyDigestNotification';

describe('Automated Pakistan Motorway & Ground Fog Advisory', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('parses WMO ICAO METAR ground fog, mist, CAVOK, and negative temperatures accurately', () => {
    const denseFsd = parseMetarObservation('OPFA 290400Z 00000KT 0400 FG NSC 12/11 Q1024');
    expect(denseFsd).not.toBeNull();
    expect(denseFsd?.icao).toBe('OPFA');
    expect(denseFsd?.visibilityMeters).toBe(400);
    expect(denseFsd?.visibilityKm).toBe(0.4);
    expect(denseFsd?.tempC).toBe(12);
    expect(denseFsd?.dewPointC).toBe(11);
    expect(denseFsd?.phenomena).toContain('FG');
    expect(denseFsd?.fogSeverity).toBe('dense_fog_alert');

    const mistLahore = parseMetarObservation('METAR OPLA 290430Z 04004KT 1000 BR FEW020 14/13 Q1022');
    expect(mistLahore?.icao).toBe('OPLA');
    expect(mistLahore?.visibilityMeters).toBe(1000);
    expect(mistLahore?.fogSeverity).toBe('mist_caution');

    const clearIsb = parseMetarObservation('OPIS 290400Z 12008KT CAVOK M01/M05 Q1020');
    expect(clearIsb?.visibilityMeters).toBe(10000);
    expect(clearIsb?.tempC).toBe(-1);
    expect(clearIsb?.dewPointC).toBe(-5);
    expect(clearIsb?.fogSeverity).toBe('none');
  });

  it('parses multi-line Pakistan METAR feed into station lookup map', () => {
    const feed = [
      'OPFA 290400Z 00000KT 0500 BR NSC 15/13 Q1024',
      'OPMT 290400Z 00000KT 0800 BR 16/15 Q1023',
      'OPKC 290400Z 25010KT 8000 SKC 25/14 Q1018'
    ].join('\n');

    const map = parseMetarFeed(feed);
    expect(Object.keys(map)).toEqual(['OPFA', 'OPMT', 'OPKC']);
    expect(map.OPFA.fogSeverity).toBe('dense_fog_alert');
    expect(map.OPMT.fogSeverity).toBe('mist_caution');
    expect(map.OPKC.fogSeverity).toBe('none');
  });

  it('maps Pakistani locations to nearest motorway METAR corridor station', () => {
    const samundriNearest = findNearestPakistanMetarStation(31.0632, 72.9602);
    expect(samundriNearest.station.icao).toBe('OPFA');
    expect(samundriNearest.station.corridors).toContain('M-4');

    const lahoreNearest = findNearestPakistanMetarStation(31.5204, 74.3587);
    expect(lahoreNearest.station.icao).toBe('OPLA');
    expect(lahoreNearest.station.corridors).toContain('M-2');
  });

  it('filters Geo News RSS XML for recent motorway fog/closure bulletins and ignores old/unrelated items', () => {
    const now = Date.UTC(2026, 10, 29, 6, 0, 0);
    const recentPub = new Date(now - 60 * 60 * 1000).toUTCString();
    const stalePub = new Date(now - 14 * 60 * 60 * 1000).toUTCString();

    const sampleXml = `
      <rss><channel>
        <item>
          <title><![CDATA[Cricket match rescheduled in Karachi]]></title>
          <link>https://www.geo.tv/latest/1</link>
          <pubDate>${recentPub}</pubDate>
          <description><![CDATA[Sports update]]></description>
        </item>
        <item>
          <title><![CDATA[M-2 motorway closed from Lahore to Kot Momin due to dense fog]]></title>
          <link>https://www.geo.tv/latest/2</link>
          <pubDate>${stalePub}</pubDate>
          <description><![CDATA[Old closure item]]></description>
        </item>
        <item>
          <title><![CDATA[Dense fog forces closure of M-3 & M-4 motorways in Punjab]]></title>
          <link>https://www.geo.tv/latest/3</link>
          <pubDate>${recentPub}</pubDate>
          <description><![CDATA[NHMP advises drivers to avoid travel]]></description>
        </item>
      </channel></rss>
    `;

    const alert = parseGeoNewsMotorwayRss(sampleXml, now);
    expect(alert).not.toBeNull();
    expect(alert?.status).toBe('closed');
    expect(alert?.title).toContain('M-3 & M-4');
    expect(alert?.link).toBe('https://www.geo.tv/latest/3');

    const reopenedXml = `
      <rss><channel>
        <item>
          <title><![CDATA[M-2 motorway reopened for traffic after fog clears]]></title>
          <link>https://www.geo.tv/latest/4</link>
          <pubDate>${recentPub}</pubDate>
          <description><![CDATA[Traffic restored by NHMP]]></description>
        </item>
      </channel></rss>
    `;
    const reopened = parseGeoNewsMotorwayRss(reopenedXml, now);
    expect(reopened?.status).toBe('reopened');
  });

  it('overrides clear forecast visibility when physical ground METAR visibility drops into fog, and detects dew-point fog risk', () => {
    // Open-Meteo says clear sky (weather_code 0, vis 10km) while Faisalabad METAR sensor reports 500m fog
    const sensorTriggered = decodeWeatherAndMotorway({
      temperature_2m: 14,
      weather_code: 0,
      visibility: 10000,
      wind_speed_10m: 4,
      groundVisibilityMeters: 500,
      groundFogSeverity: 'dense_fog_alert'
    });
    expect(sensorTriggered.fogWarning).toBe(true);
    expect(sensorTriggered.safetyLevel).toBe('alert');
    expect(sensorTriggered.visibilityKm).toBe(0.5);
    expect(sensorTriggered.roadStatusEn).toContain('Dense Fog');

    // Dew-point radiation fog spread <= 2.5C with high humidity & calm wind
    const dewFog = decodeWeatherAndMotorway({
      temperature_2m: 11,
      dew_point_2m: 10,
      relative_humidity_2m: 93,
      wind_speed_10m: 5,
      visibility: 2500,
      weather_code: 0
    });
    expect(dewFog.fogWarning).toBe(true);
    expect(dewFog.safetyLevel).toBe('caution');

    // Truly clear conditions should prompt verifying NHMP 130 instead of blind road-open claim
    const clearDay = decodeWeatherAndMotorway({
      temperature_2m: 26,
      dew_point_2m: 10,
      relative_humidity_2m: 38,
      wind_speed_10m: 12,
      visibility: 10000,
      weather_code: 0
    });
    expect(clearDay.fogWarning).toBe(false);
    expect(clearDay.roadStatusEn).toContain('NHMP 130');
    expect(clearDay.roadStatusUr).toContain('130');
  });
});
