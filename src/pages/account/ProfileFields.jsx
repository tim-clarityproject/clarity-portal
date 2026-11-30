import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { Button, Choice, ErrorMessage, TextField, useToast } from '../../components/design';
import useRoleWords, { noteRole } from '../../lib/useRoleWords';
import { friendlyError, needsConnection, isOffline } from '../../lib/friendlyError';
import { hasPassword, signsInWithGoogle } from '../../lib/signIn/account';
import { returnAddress } from '../../lib/signIn/addresses';
import { ADD_FIRST_NAME, DIDNT_SEND, EMAIL_NOT_RIGHT, looksLikeEmail, SAME_EMAIL, TOO_MANY } from '../../lib/signIn/words';
import { limitName, NAME_TOO_LONG } from '../../lib/nameLimit';

// My Account, Profile (walk item 25, 27 Nov; example-pages-25nov.html "My Account", Profile): two
// questions with their boxes, "What should we call you?" and "What's your email?", in place of the
// rows that opened their own pages.
//
// The name saves as the Edit profile page did (profiles.first_name), when the box is left or Enter is
// pressed. The email keeps sign-in rules 25 and 43 exactly: a new email is sent through the same
// Supabase call as the Email page, then the Email page opens on "Check your email" (it reads the
// waiting address from the account), so the two links, Send it again and every message stay that
// page's. Someone who signs in with Google sees their email, not to be typed over; the pane says
// "You sign in with Google." where Change my password would be.

const lines = (words) => (Array.isArray(words) ? words.join(' ') : words);

// Stage E (Stage C's "your calls", item 25): Profile has the last name, the role and the organisation back. The role
// is person_settings.describes_you, which chooses every example in the portal (writing rule 6) and the words for
// [team], [organisation] and the rest (roleWords.js): changing it changes them at once (noteRole). The last name and
// the organisation are profiles.last_name and profiles.organisation, as the old Edit profile page kept them.
const ROLE_OPTIONS = Object.freeze([
  { value: 'ceo_executive', label: 'CEO or executive' },
  { value: 'head_coach', label: 'Head coach' },
  { value: 'leader', label: 'Leader' },
  { value: 'other', label: 'Other' },
]);
const ORGANISATION_MAX = 120;
const SAVE_PROBLEM = (what) => (isOffline() ? needsConnection(`Saving your ${what}`) : `Your ${what} didn’t save. Check your connection and try again.`);

/** A box that saves itself when it's left or Enter is pressed, as the name does. */
function SavingBox({ label, saved, loading, onSave, limit, autoComplete, problemWord }) {
  const toast = useToast();
  const [value, setValue] = useState(saved);
  const [problem, setProblem] = useState('');
  const typed = useRef(false);
  const was = useRef(saved);
  useEffect(() => {
    was.current = saved;
    if (!typed.current) setValue(saved);
  }, [saved]);
  const save = async () => {
    const next = value.trim();
    if (next === (was.current || '').trim()) { setProblem(''); return; }
    const ok = await onSave(next);
    if (!ok) { setProblem(SAVE_PROBLEM(problemWord)); return; }
    setProblem('');
    was.current = next;
    typed.current = false;
    toast.show('Saved');
  };
  return (
    <div className="acct-field">
      <TextField
        label={label}
        value={loading && !typed.current ? '' : value}
        autoComplete={autoComplete}
        aria-busy={loading || undefined}
        onChange={(e) => {
          typed.current = true;
          const { value: v, over } = limit(e.target.value);
          setProblem(over || '');
          setValue(v);
        }}
        onBlur={save}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } }}
      />
      {problem ? <ErrorMessage>{problem}</ErrorMessage> : null}
    </div>
  );
}

const limitOrganisation = (text) => (text.length > ORGANISATION_MAX
  ? { value: text.slice(0, ORGANISATION_MAX), over: `Keep it to ${ORGANISATION_MAX} characters.` }
  : { value: text, over: false });
const limitLastName = (text) => {
  const { value, over } = limitName(text);
  return { value, over: over ? NAME_TOO_LONG : false };
};

export default function ProfileFields({ user, firstName, loading, onNameSaved }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { words } = useRoleWords();
  // The last name, the organisation and the role, read here (Stage E).
  const [more, setMore] = useState({ lastName: '', organisation: '', role: null, loaded: false });
  const [roleProblem, setRoleProblem] = useState('');
  useEffect(() => {
    if (!user?.id) return undefined;
    let live = true;
    Promise.all([
      supabase.from('profiles').select('last_name, organisation').eq('id', user.id).limit(1),
      supabase.from('person_settings').select('describes_you').eq('user_id', user.id).limit(1),
    ]).then(([p, r]) => {
      if (!live) return;
      setMore({
        lastName: p.data?.[0]?.last_name || '',
        organisation: p.data?.[0]?.organisation || '',
        role: r.data?.[0]?.describes_you || null,
        loaded: true,
      });
    }, () => { if (live) setMore((m) => ({ ...m, loaded: true })); });
    return () => { live = false; };
  }, [user?.id]);
  const saveProfile = async (patch) => {
    const { data, error } = await supabase.from('profiles').update(patch).eq('id', user.id).select('id');
    return !error && Boolean(data?.length);
  };
  const chooseRole = async (role) => {
    const before = more.role;
    if (role === before) return;
    setMore((m) => ({ ...m, role }));
    setRoleProblem('');
    const { error } = await supabase.from('person_settings').upsert({ user_id: user.id, describes_you: role }, { onConflict: 'user_id' });
    if (error) {
      setMore((m) => ({ ...m, role: before }));
      setRoleProblem(SAVE_PROBLEM('role'));
      return;
    }
    // Every example and role word changes at once (useRoleWords).
    noteRole(user.id, role);
    toast.show('Saved');
  };
  const [name, setName] = useState(firstName);
  const [nameProblem, setNameProblem] = useState('');
  const savedName = useRef(firstName);
  const nameTyped = useRef(false);
  useEffect(() => {
    // The box follows the saved name until they type in it.
    savedName.current = firstName;
    if (!nameTyped.current) setName(firstName);
  }, [firstName]);

  const saveName = async () => {
    const next = name.trim();
    if (next === (savedName.current || '').trim()) { setNameProblem(''); return; }
    if (!next) { setNameProblem(ADD_FIRST_NAME); return; }
    setNameProblem('');
    const { data, error } = await supabase.from('profiles').update({ first_name: next }).eq('id', user.id).select('first_name');
    if (error || !data?.length) {
      setNameProblem(isOffline() ? needsConnection('Saving your name') : 'Your name didn’t save. Check your connection and try again.');
      return;
    }
    savedName.current = next;
    nameTyped.current = false;
    onNameSaved?.(next);
    toast.show('Saved');
  };

  const canChangeEmail = user && !signsInWithGoogle(user) && hasPassword(user);
  const [email, setEmail] = useState(user?.email || '');
  const [emailProblem, setEmailProblem] = useState(null);
  const busy = useRef(false);
  const emailTyped = useRef(false);
  useEffect(() => {
    if (!emailTyped.current) setEmail(user?.email || '');
  }, [user?.email]);
  const emailChanged = email.trim().toLowerCase() !== (user?.email || '').toLowerCase();

  const sendEmail = async (e) => {
    e.preventDefault();
    if (busy.current || !canChangeEmail) return;
    setEmailProblem(null);
    const address = email.trim();
    if (!looksLikeEmail(address)) { setEmailProblem(EMAIL_NOT_RIGHT); return; }
    if (address.toLowerCase() === (user.email || '').toLowerCase()) { setEmailProblem(SAME_EMAIL); return; }
    if (isOffline()) { setEmailProblem(needsConnection('Sending the link')); return; }
    busy.current = true;
    try {
      const { error } = await supabase.auth
        .updateUser({ email: address }, { emailRedirectTo: returnAddress('emailChange', window.location.origin) })
        .catch((err) => ({ error: err }));
      if (error) {
        if (error.status === 429 || /rate limit|too many|security purposes/i.test(error.message || '')) setEmailProblem(TOO_MANY);
        else if (error.code === 'email_exists' || /already (been )?registered|already exists/i.test(error.message || '')) setEmailProblem(['There’s already an account with this email.', 'Enter a different one to carry on.']);
        else setEmailProblem(friendlyError(error, DIDNT_SEND.join(' '), 'Sending the link'));
        return;
      }
      // "Check your email", with its two links, is the Email page's (sign-in rule 43).
      navigate('/my-account/email');
    } finally {
      busy.current = false;
    }
  };

  return (
    <div className="acct-fields">
      <div className="acct-field">
        <TextField
          label="What should we call you?"
          value={loading && !nameTyped.current ? '' : name}
          autoComplete="given-name"
          aria-busy={loading || undefined}
          onChange={(e) => {
            nameTyped.current = true;
            const { value, over } = limitName(e.target.value);
            setNameProblem(over ? NAME_TOO_LONG : '');
            setName(value);
          }}
          onBlur={saveName}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveName(); } }}
        />
        {nameProblem ? <ErrorMessage>{nameProblem}</ErrorMessage> : null}
      </div>
      <SavingBox
        label="What’s your last name?"
        saved={more.lastName}
        loading={!more.loaded}
        autoComplete="family-name"
        limit={limitLastName}
        problemWord="last name"
        onSave={(v) => saveProfile({ last_name: v || null })}
      />
      <form className="acct-field" onSubmit={sendEmail} noValidate>
        <TextField
          label="What’s your email?"
          type="email"
          autoComplete="email"
          value={email}
          readOnly={!canChangeEmail}
          onChange={(e) => { emailTyped.current = true; setEmailProblem(null); setEmail(e.target.value); }}
        />
        {emailProblem ? <ErrorMessage>{lines(emailProblem)}</ErrorMessage> : null}
        {canChangeEmail && emailChanged ? (
          <div className="acct-field-save">
            <Button type="submit" variant="outline">Save my new email</Button>
          </div>
        ) : null}
      </form>
      <div className="acct-field">
        <Choice label="Which best describes you?" options={ROLE_OPTIONS} value={more.role} onChange={chooseRole} form="rows" />
        {roleProblem ? <ErrorMessage>{roleProblem}</ErrorMessage> : null}
      </div>
      <SavingBox
        label={`What’s your ${words.organisation}?`}
        saved={more.organisation}
        loading={!more.loaded}
        autoComplete="organization"
        limit={limitOrganisation}
        problemWord={words.organisation}
        onSave={(v) => saveProfile({ organisation: v || null })}
      />
    </div>
  );
}
