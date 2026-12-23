/** The hours of the journey: what fast travel steps through, and what each is called.
 * The keys are light presets (main.js lightPresets), which keep their old names because capture tools call them;
 * only the labels follow the sun: first the early morning, when the night's cold air still lies in the valley as fog (the one hour
 * with fog, and the hour the game starts in), then sun ~30°, ~14°, ~7°, then below the horizon, and the full moon. The clear
 * morning stays in the dev light menu but is not part of the journey. */
export const JOURNEY=['fog','golden','amber','dusk','bluehour','twilight','moon'];
export const HOUR_LABELS={
  golden:'Late afternoon',amber:'Golden hour',dusk:'Twilight',bluehour:'Blue hour',twilight:'Dusk',
  day:'Clear morning',moon:'Full moon',fog:'Morning fog',
};
/** The hours a guided course is flown in: from the morning fog up to golden hour. */
export const COURSE_HOURS=['fog','golden','amber'];
/** The hour a journey to a course arrives at: the next hour if courses are flown in it, else the next day's morning fog. */
export const courseHour=name=>COURSE_HOURS.includes(nextHour(name))?nextHour(name):COURSE_HOURS[0];
/** The hour after `name`; one outside the journey (picked in the dev menu) rejoins it at the start. */
export const nextHour=name=>JOURNEY[(JOURNEY.indexOf(name)+1)%JOURNEY.length];
