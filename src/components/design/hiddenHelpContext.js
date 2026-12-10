import { createContext } from 'react';

// Where "Don’t show me this again" is kept (B455, cycle 34). The client portal keeps its hidden help in the person's
// settings (useHiddenHelp.js); the coach portal provides its own here, kept with the coach's settings
// (coach_settings.hidden_help, migration 050; src/pages/coach/help.jsx), so every ⓘ and explanation link the coach
// hides is saved, read back and shown again (Settings, Appearance) in that one place. `null` outside the coach portal.
export const HiddenHelpContext = createContext(null);
