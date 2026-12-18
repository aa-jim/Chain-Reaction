import { useNavigate } from 'react-router-dom';
import { RulesButton, SiteChrome } from '../components/ui';
import { strings } from '../content/strings';
import { HowToPlayContent } from './HowToPlayContent';

export function HowToPlayScreen(): JSX.Element {
  const navigate = useNavigate();
  const goBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate('/');
  };

  return (
    <SiteChrome meta={{ kind: 'tagline' }} right={<RulesButton />} index={strings.screens.howToPlay}>
      <HowToPlayContent onBack={goBack} headingLevel="h1" />
    </SiteChrome>
  );
}
