import {activityProfile,resolveDeviceProfile,estimateActivityCalories,xmlEsc} from '../../dist/activity-core.js';

function generateTCX(sim, settings) {
  const profile=activityProfile(settings.activityType),cycling=profile.id==='sepeda',cadDivisor=cycling?1:2;
  const {trackpoints,stats}=sim;
  const hrEnabled=settings.hrEnabled!==false && stats.hrEnabled!==false;
  const cadEnabled=settings.cadEnabled!==false && stats.cadEnabled!==false;
  const deviceProfile=settings.includeDevice===false?null:resolveDeviceProfile(settings.device);
  const startIso=new Date(settings.startUtcMs).toISOString();
  const calories=stats.calories || estimateActivityCalories(stats,settings);
  if(calories.kcal>65535)throw new Error('Estimasi kalori melebihi batas format TCX (65.535 kcal). Kurangi jarak atau periksa berat badan.');
  const version='<Version><VersionMajor>0</VersionMajor><VersionMinor>0</VersionMinor></Version>';
  const lines=[`<?xml version="1.0" encoding="UTF-8"?>`,
    '<!-- PNS — Pegawai Negeri Strava. Data simulasi, bukan rekaman perangkat nyata. -->',
    '<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2" xmlns:ae="http://www.garmin.com/xmlschemas/ActivityExtension/v2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">',
    `<Activities><Activity Sport="${profile.sport}">`,`<Id>${startIso}</Id>`,`<Lap StartTime="${startIso}">`,
    `<TotalTimeSeconds>${stats.totalDurSec.toFixed(3)}</TotalTimeSeconds>`,
    `<DistanceMeters>${stats.totalDist.toFixed(3)}</DistanceMeters>`,
    `<MaximumSpeed>${trackpoints.reduce((maximum,p)=>Math.max(maximum,p.speed),0).toFixed(6)}</MaximumSpeed>`,
    `<Calories>${calories.kcal}</Calories>`];
  if(hrEnabled)lines.push(`<AverageHeartRateBpm><Value>${stats.avgHr}</Value></AverageHeartRateBpm>`,`<MaximumHeartRateBpm><Value>${stats.maxHr}</Value></MaximumHeartRateBpm>`);
  lines.push('<Intensity>Active</Intensity>');
  if(cadEnabled)lines.push(`<Cadence>${Math.round(stats.avgCad/cadDivisor)}</Cadence>`);
  lines.push('<TriggerMethod>Manual</TriggerMethod>','<Track>');
  for(const tp of trackpoints){
    lines.push('<Trackpoint>',`<Time>${new Date(tp.utcMs).toISOString()}</Time>`,
      `<Position><LatitudeDegrees>${tp.lat.toFixed(8)}</LatitudeDegrees><LongitudeDegrees>${tp.lon.toFixed(8)}</LongitudeDegrees></Position>`);
    if(Number.isFinite(tp.ele))lines.push(`<AltitudeMeters>${tp.ele.toFixed(3)}</AltitudeMeters>`);
    lines.push(`<DistanceMeters>${tp.dist.toFixed(3)}</DistanceMeters>`);
    if(hrEnabled)lines.push(`<HeartRateBpm><Value>${tp.hr}</Value></HeartRateBpm>`);
    if(cadEnabled)lines.push(`<Cadence>${Math.round(tp.cad/cadDivisor)}</Cadence>`);
    lines.push(`<Extensions><ae:TPX><ae:Speed>${tp.speed.toFixed(6)}</ae:Speed>`);
    if(cadEnabled&&!cycling)lines.push(`<ae:RunCadence>${Math.round(tp.cad/2)}</ae:RunCadence>`);
    lines.push('</ae:TPX></Extensions>','</Trackpoint>');
  }
  lines.push('</Track>',`<Extensions><ae:LX><ae:AvgSpeed>${(1000/settings.avgPaceSecPerKm).toFixed(6)}</ae:AvgSpeed>`);
  if(cadEnabled&&!cycling)lines.push(`<ae:AvgRunCadence>${Math.round(stats.avgCad/2)}</ae:AvgRunCadence>`);
  lines.push('</ae:LX></Extensions>','</Lap>',`<Notes>${xmlEsc(settings.runName||profile.name)}${settings.runDesc?' — '+xmlEsc(settings.runDesc):''} | ${profile.label} | Data simulasi PNS; bukan rekaman perangkat nyata.</Notes>`,
    ...(!deviceProfile?[]:[`<Creator xsi:type="Device_t"><Name>${xmlEsc(deviceProfile.creatorName)}</Name><UnitId>0</UnitId><ProductID>${deviceProfile.productId}</ProductID>${version}</Creator>`]),
    '</Activity></Activities>',
    '<Author xsi:type="Application_t"><Name>PNS — Pegawai Negeri Strava – Simulated Activity Generator</Name><Build><Version><VersionMajor>2</VersionMajor><VersionMinor>0</VersionMinor></Version></Build><LangID>ID</LangID><PartNumber>PNS-00000-02</PartNumber></Author>',
    '</TrainingCenterDatabase>');
  return lines.join('\n');
}
export {generateTCX};
