import { useNavigate } from 'react-router-dom';
import { MoreLink } from '../../components/design';

// The quiet Tools link on Today's opening and a session's page (NEXT.md 9 Dec 17:55): opens Tools (Tools.jsx), where
// every guest tool's standing link is a search and a press away during a call.
export function ToolsLink({ className = '' }) {
  const navigate = useNavigate();
  return <MoreLink className={`cc-tools-link ${className}`.trim()} onClick={() => navigate('/coach/tools')}>Tools</MoreLink>;
}
