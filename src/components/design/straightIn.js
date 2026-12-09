import { createContext } from 'react';

// A tool opened straight in from a coach's standing link (NEXT.md 9 Dec 17:55; StraightIn.jsx): nothing is saved
// until the end, so the guided frame says "Step 3 of 8" where it would say Saved (Tim's calm step count for screen
// sharing), the first question has the one line "Only you see this until you save it.", and the eye says so too.
export const StraightInContext = createContext(false);
export const ONLY_YOU_LINE = 'Only you see this until you save it.';

// Tim, 17:55: "a calm 'Step 3 of 8' so Tim can say where they are" on a shared screen. The one place a step count is
// drawn (tool-frame.test.mjs allows this file alone; every other frame still draws none, 8 Dec 00:00 item 3).
export const stepCountWords = (n, of) => `Step ${n} of ${of}`;
