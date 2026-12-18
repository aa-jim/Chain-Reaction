import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { NAME_MAX_LENGTH, ROOM_CODE_LENGTH, roomCodeSchema } from '@exquisite-chain/shared-types';
import {
  Button,
  MarginNote,
  RulesButton,
  ScreenHeader,
  SiteChrome,
  cx,
} from '../components/ui';
import ui from '../components/ui.module.css';
import { strings } from '../content/strings';
import { getSocket } from '../lib/socket';
import { saveSession } from '../session/storage';
import form from './FormScreen.module.css';
import styles from './FormScreen.module.css';

interface JoinErrors {
  code?: string;
  name?: string;
  general?: string;
}

function sanitizeCodeInput(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, ROOM_CODE_LENGTH);
}

export function JoinScreen(): JSX.Element {
  const copy = strings.join;
  const navigate = useNavigate();
  const socket = getSocket();
  const [searchParams] = useSearchParams();
  const initialCode = sanitizeCodeInput(searchParams.get('code') ?? '');
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState('');
  const [errors, setErrors] = useState<JoinErrors>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!socket.connected) socket.connect();
  }, [socket]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const parsedCode = roomCodeSchema.safeParse(code);
    const trimmed = name.replace(/\s+/g, ' ').trim();
    const next: JoinErrors = {};
    if (!parsedCode.success) next.code = copy.codeError;
    if (!trimmed) next.name = copy.nameErrorEmpty;
    if (next.code || next.name) {
      setErrors(next);
      return;
    }
    if (!parsedCode.success) return;

    setBusy(true);
    setErrors({});
    socket.emit('room:join', { code: parsedCode.data, name: trimmed }, (result) => {
      setBusy(false);
      if (!result.ok) {
        switch (result.error.code) {
          case 'invalid_code':
          case 'room_not_found':
            setErrors({ code: copy.errors.invalid_code });
            break;
          case 'room_full':
            setErrors({ general: copy.errors.room_full });
            break;
          case 'already_started':
            setErrors({ general: copy.errors.already_started });
            break;
          case 'invalid_name':
            setErrors({ name: copy.nameErrorEmpty });
            break;
          default:
            setErrors({ general: copy.genericError });
        }
        return;
      }
      const grant = result.data;
      saveSession({ code: grant.code, playerId: grant.playerId, sessionToken: grant.sessionToken });
      navigate(`/room/${grant.code}`);
    });
  };

  return (
    <SiteChrome meta={{ kind: 'tagline' }} right={<RulesButton />} index={strings.screens.join}>
      <ScreenHeader eyebrow={copy.eyebrow} title={copy.title} lead={copy.lead} />
      <div className={cx(ui.split, styles.splitSpace)}>
        <section className={cx(ui.card, form.card)} aria-label={copy.title}>
          <form className={form.form} onSubmit={submit} noValidate>
            {errors.general ? (
              <p className={cx(ui.errorBanner, form.banner)} role="alert">
                {errors.general}
              </p>
            ) : null}

            <div className={ui.field}>
              <label className={cx(ui.fieldLabel, ui.fieldLabelMono)} htmlFor="join-code">
                {copy.codeLabel}
              </label>
              <input
                id="join-code"
                name="code"
                className={cx(ui.input, errors.code && ui.inputError, styles.codeInput)}
                type="text"
                value={code}
                maxLength={ROOM_CODE_LENGTH}
                placeholder={copy.codePlaceholder}
                autoComplete="off"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                inputMode="text"
                autoFocus={!initialCode}
                aria-invalid={Boolean(errors.code)}
                aria-describedby={errors.code ? 'join-code-helper join-code-error' : 'join-code-helper'}
                onChange={(event) => {
                  setCode(sanitizeCodeInput(event.target.value));
                  if (errors.code || errors.general) setErrors((prev) => ({ ...prev, code: undefined, general: undefined }));
                }}
              />
              <p id="join-code-helper" className={ui.helperText}>
                {errors.code ? '' : copy.codeHelper}
              </p>
              {errors.code ? (
                <p id="join-code-error" className={ui.errorText} role="alert">
                  {errors.code}
                </p>
              ) : null}
            </div>

            <div className={ui.field}>
              <label className={ui.fieldLabel} htmlFor="join-name">
                {copy.nameLabel}
              </label>
              <input
                id="join-name"
                name="name"
                className={cx(ui.input, errors.name && ui.inputError)}
                type="text"
                value={name}
                maxLength={NAME_MAX_LENGTH}
                placeholder={copy.namePlaceholder}
                autoComplete="off"
                autoCapitalize="words"
                autoFocus={Boolean(initialCode)}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? 'join-name-helper join-name-error' : 'join-name-helper'}
                onChange={(event) => {
                  setName(event.target.value);
                  if (errors.name || errors.general) setErrors((prev) => ({ ...prev, name: undefined, general: undefined }));
                }}
              />
              <p id="join-name-helper" className={ui.helperText}>
                {copy.nameHelper}
              </p>
              {errors.name ? (
                <p id="join-name-error" className={ui.errorText} role="alert">
                  {errors.name}
                </p>
              ) : null}
            </div>

            <div className={form.actions}>
              <Button type="submit" variant="primary" className={form.primary} disabled={busy}>
                {busy ? copy.busy : copy.submit}
              </Button>
              <Link to="/" className={cx(ui.btn, ui.btnSecondary, form.secondary)}>
                {copy.back}
              </Link>
            </div>
          </form>
        </section>
        <MarginNote
          eyebrow={copy.marginEyebrow}
          title={copy.marginTitle}
          body={copy.marginBody}
          note={copy.marginNote}
          className={styles.margin}
        />
      </div>
    </SiteChrome>
  );
}
