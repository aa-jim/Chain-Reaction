import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { NAME_MAX_LENGTH } from '@exquisite-chain/shared-types';
import { Button, RulesButton, ScreenHeader, SiteChrome, cx } from '../components/ui';
import ui from '../components/ui.module.css';
import { strings } from '../content/strings';
import { getSocket } from '../lib/socket';
import { saveSession } from '../session/storage';
import form from './FormScreen.module.css';

export function CreateScreen(): JSX.Element {
  const copy = strings.create;
  const navigate = useNavigate();
  const socket = getSocket();
  const [name, setName] = useState('');
  const [showEmptyError, setShowEmptyError] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!socket.connected) socket.connect();
  }, [socket]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const trimmed = name.replace(/\s+/g, ' ').trim();
    if (!trimmed) {
      setShowEmptyError(true);
      setServerError(null);
      return;
    }
    setBusy(true);
    setServerError(null);
    socket.emit('room:create', { hostName: trimmed }, (result) => {
      setBusy(false);
      if (!result.ok) {
        setServerError(result.error.code === 'invalid_name' ? copy.nameError : copy.genericError);
        return;
      }
      const grant = result.data;
      saveSession({ code: grant.code, playerId: grant.playerId, sessionToken: grant.sessionToken });
      navigate(`/room/${grant.code}`);
    });
  };

  const error = showEmptyError ? copy.nameError : serverError;

  return (
    <SiteChrome meta={{ kind: 'tagline' }} right={<RulesButton />} index={strings.screens.create}>
      <ScreenHeader title={copy.title} />

      <div className={form.wrap}>
        <section className={cx(ui.card, form.card)} aria-label={copy.title}>
          <form className={form.form} onSubmit={submit} noValidate>
            <div className={ui.field}>
              <label className={ui.fieldLabel} htmlFor="create-name">
                {copy.nameLabel}
              </label>
              <input
                id="create-name"
                name="name"
                className={cx(ui.input, showEmptyError && ui.inputError)}
                type="text"
                value={name}
                maxLength={NAME_MAX_LENGTH}
                placeholder={showEmptyError ? copy.namePlaceholderError : copy.namePlaceholder}
                autoComplete="off"
                autoCapitalize="words"
                autoFocus
                aria-invalid={showEmptyError}
                aria-describedby={error ? 'create-name-error' : undefined}
                onChange={(event) => {
                  setName(event.target.value);
                  if (showEmptyError && event.target.value.trim()) setShowEmptyError(false);
                  if (serverError) setServerError(null);
                }}
              />
              {error ? (
                <p id="create-name-error" className={ui.errorText} role="alert">
                  {error}
                </p>
              ) : null}
            </div>

            <div className={form.actions}>
              <Button
                type="submit"
                variant="primary"
                className={form.primary}
                disabled={busy || showEmptyError}
              >
                {busy ? copy.busy : copy.submit}
              </Button>
              <Link to="/" className={cx(ui.btn, ui.btnSecondary, ui.btnMd, form.secondary)}>
                {copy.back}
              </Link>
            </div>
          </form>
        </section>
      </div>
    </SiteChrome>
  );
}
