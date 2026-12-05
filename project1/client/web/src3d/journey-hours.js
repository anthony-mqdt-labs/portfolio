/** The hours of the journey: what fast travel steps through, and what each is called.
 * The keys are light presets (main.js lightPresets), which keep their old names because capture tools call them;
 * only the labels follow the sun: sun ~30°, ~14°, ~7°, then below the horizon. Full moon, valley fog and the
 * clear morning stay in the dev light menu but are not part of the journey. */
export const JOURNEY=['golden','amber','dusk','bluehour','twilight'];
export const HOUR_LABELS={
  golden:'Late afternoon',amber:'Golden hour',dusk:'Twilight',bluehour:'Blue hour',twilight:'Dusk',
  day:'Clear morning',moon:'Full moon',fog:'Valley fog',
};
/** The hour after `name`; one outside the journey (picked in the dev menu) rejoins it at the start. */
export const nextHour=name=>JOURNEY[(JOURNEY.indexOf(name)+1)%JOURNEY.length];
