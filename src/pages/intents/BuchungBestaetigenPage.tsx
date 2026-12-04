/**
 * Buchung bestätigen — 3-Schritt-Wizard.
 * Steps: 1) Angefragte Buchung auswählen → 2) Angaben und Verordnung prüfen → 3) Bestätigen.
 * Reads: buchungen (Status Angefragt). Writes: buchungen (buchungsstatus = bestaetigt, via useBuchungBestaetigenFlow).
 * Composes: IntentWizardShell, EntitySelectStep, StepNav, SummaryStep, SuccessStep, StatusBadge.
 */
import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { IconCheck, IconX, IconFileText } from '@tabler/icons-react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { fieldText, fieldLookup, fieldDate } from '@/lib/journey';
import { useBuchungBestaetigenFlow } from '@/lib/journey/flows/BuchungBestaetigen';
import { tx } from '@/i18n';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
      <dt className="text-sm text-muted-foreground sm:w-48 sm:shrink-0">{label}</dt>
      <dd className="min-w-0 break-words text-sm text-foreground">{children}</dd>
    </div>
  );
}

export default function BuchungBestaetigenPage() {
  const [step, setStep] = useState(1);
  const flow = useBuchungBestaetigenFlow({
    steps: { buchungen: 1 },
    items: {
      buchungen: (r, ctx) => ({
        id: r.id,
        title: `${fieldText(r, 'vorname')} ${fieldText(r, 'nachname')}`.trim() || tx('Ohne Namen'),
        subtitle: ctx.ref('termin') ?? fieldText(r, 'beschwerden'),
      }),
    },
    where: {
      buchungen: r => fieldLookup(r, 'buchungsstatus')?.key === 'angefragt',
    },
  });

  const pick = flow.pick('buchungen');
  const selectedId = pick.selectedId;
  const rec = selectedId ? flow.picks.buchungen.recordOf(selectedId) : undefined;

  const hatVerordnung = rec ? Boolean(rec.fields.hat_verordnung) : false;
  const datei = rec ? rec.fields.verordnung_datei : null;
  const hatDatei = typeof datei === 'string' && datei.length > 0;
  const geburt = rec ? fieldDate(rec, 'geburtsdatum') : null;
  const kasse = rec ? fieldLookup(rec, 'krankenkasse') : null;
  const status = rec ? fieldLookup(rec, 'buchungsstatus') : null;

  return (
    <IntentWizardShell
      title={tx('Buchung bestätigen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Prüfe eine angefragte Buchung samt Verordnung und bestätige sie.'),
        needs: [tx('Die angefragte Buchung'), tx('Die Verordnung des Patienten')],
      }}
    >
      <WizardStep label={tx('Buchung')} description={tx('Welche angefragte Buchung möchtest du prüfen?')}>
        <EntitySelectStep
          {...flow.picks.buchungen.select}
          {...pick}
          avatar="initials"
          searchPlaceholder={tx('Name suchen …')}
          emptyText={tx('Aktuell gibt es keine Buchung mit Status „Angefragt“.')}
        />
      </WizardStep>

      <WizardStep
        label={tx('Prüfen')}
        heading={tx('Angaben prüfen')}
        description={tx('Stimmen die Angaben und liegt die Verordnung vor?')}
      >
        {rec ? (
          <div className="space-y-4">
            <dl className="space-y-3 overflow-hidden rounded-2xl border border-border bg-card p-4">
              <Row label={tx('Patient')}>
                {`${fieldText(rec, 'vorname')} ${fieldText(rec, 'nachname')}`.trim()}
              </Row>
              <Row label={tx('Termin')}>{flow.picks.buchungen.refLabel(rec, 'termin') ?? '—'}</Row>
              <Row label={tx('Geburtsdatum')}>{geburt ? format(parseISO(geburt), 'dd.MM.yyyy') : '—'}</Row>
              <Row label={tx('Telefon')}>{fieldText(rec, 'telefon') || '—'}</Row>
              <Row label={tx('E-Mail')}>{fieldText(rec, 'email') || '—'}</Row>
              <Row label={tx('Beschwerden')}>{fieldText(rec, 'beschwerden') || '—'}</Row>
              <Row label={tx('Krankenkasse')}>{kasse?.label ?? '—'}</Row>
              <Row label={tx('Status')}>
                {status ? <StatusBadge statusKey={status.key} label={status.label} /> : '—'}
              </Row>
            </dl>

            <div
              className={
                hatVerordnung && hatDatei
                  ? 'flex items-start gap-3 rounded-2xl border border-border bg-green-100 p-4 text-green-800'
                  : 'flex items-start gap-3 rounded-2xl border border-border bg-amber-100 p-4 text-amber-800'
              }
            >
              {hatVerordnung && hatDatei ? (
                <IconCheck size={20} className="mt-0.5 shrink-0" />
              ) : (
                <IconX size={20} className="mt-0.5 shrink-0" />
              )}
              <div className="min-w-0 space-y-1 text-sm">
                <p className="font-medium">
                  {hatVerordnung ? tx('Verordnung angegeben') : tx('Keine Verordnung angegeben')}
                </p>
                {hatVerordnung && !hatDatei && <p>{tx('Es wurde jedoch keine Datei hochgeladen.')}</p>}
                {hatDatei && (
                  <p className="flex items-center gap-1.5">
                    <IconFileText size={16} className="shrink-0" />
                    {tx('Foto oder PDF der Verordnung liegt vor.')}
                  </p>
                )}
              </div>
            </div>

            <StepNav
              onBack={() => setStep(1)}
              onNext={() => flow.validateStep(2)}
              nextStepLabel={tx('Bestätigen')}
            />
          </div>
        ) : (
          <StepNav onBack={() => setStep(1)} nextDisabled>
            {tx('Dieser Schritt braucht die Auswahl aus Schritt 1.')}
          </StepNav>
        )}
      </WizardStep>

      <WizardStep label={tx('Bestätigen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            items={[{ key: 'buchungsstatus', label: tx('Neuer Status'), value: tx('Bestätigt') }]}
            whatHappensNext={tx('Die Buchung wird als bestätigt markiert.')}
          />
        )}
      </WizardStep>

      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          undo={flow.undo}
          actions={{ copy: false, print: false }}
          next={[
            { label: tx('Weitere Buchung bestätigen') },
            { label: tx('Buchung absagen'), href: '#/intents/buchung-absagen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
