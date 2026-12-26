/**
 * Christmas decorations are on from 1 December through the end of Christmas Day.
 * From 26 December they switch off until December comes around again.
 */
export function isChristmasSeason(date: Date = new Date()): boolean {
  return date.getMonth() === 11 && date.getDate() < 26;
}
