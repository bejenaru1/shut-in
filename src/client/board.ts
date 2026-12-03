import { mountBoard } from './lib/board';

// Opened from the feed card (tonight's top 50) or the Hall of Fame post (all time).
const sheet = document.getElementById('sheet');
if (sheet) void mountBoard(sheet, undefined);
