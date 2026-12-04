/**
 * Buchung absagen — 3-Schritt-Wizard.
 * Steps: 1) Buchung (angefragt/bestätigt) wählen → 2) zugehörigen Termin wählen → 3) Prüfen & absagen.
 * Reads: buchungen, freie_termine. Writes: buchungen (buchungsstatus=abgesagt), freie_termine (terminstatus=frei).
 * Composes: IntentWizardShell, WizardStep, EntitySelectStep, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText, fieldLookup, fieldDate } from '@/lib/journey';
import { useBuchungAbsagenFlow } from '@/lib/journey/flows/BuchungAbsagen';
import { tx } from '@/i18n';

export default function BuchungAbsagenPage() {
  const [step, setStep] = useState(1);
  const flow = useBuchungAbsagenFlow({
    steps: { buchungen: 1, freie_termine: 2 },
    items: {
      buchungen: (b, ctx) => ({
        id: b.id,
        title: `${fieldText(b, 'vorname')} ${fieldText(b, 'nachname')}`.trim(),
        subtitle: [ctx.ref('termin'), fieldText(b, 'telefon')].filter(Boolean).join(' · '),
        status: fieldLookup(b, 'buchungsstatus')?.label,
      }),
      freie_termine: t => {
        const d = fieldDate(t, 'beginn');
        return {
          id: t.id,
          title: d ? format(parseISO(d), 'dd.MM.yyyy HH:mm') : tx('Termin ohne Zeit'),
          subtitle: [fieldLookup(t, 'behandlungsart')?.label, fieldLookup(t, 'therapeutin')?.label, fieldLookup(t, 'dauer')?.label]
            .filter(Boolean).join(' · '),
          status: fieldLookup(t, 'terminstatus')?.label,
        };
      },
    },
    where: {
      buchungen: b => {
        const key = fieldLookup(b, 'buchungsstatus')?.key;
        return key === 'angefragt' || key === 'bestaetigt';
      },
    },
  });

  return (
    <IntentWizardShell
      title={tx('Buchung absagen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Sage eine Buchung ab und gib den Termin wieder frei.'),
        needs: [tx('Name der Patientin oder des Patienten'), tx('Der gebuchte Termin')],
      }}
    >
      <WizardStep label={tx('Buchung')} description={tx('Welche angefragte oder bestätigte Buchung soll abgesagt werden?')}>
        <EntitySelectStep
          {...flow.picks.buchungen.select}
          {...flow.pick('buchungen')}
          searchPlaceholder={tx('Vor- oder Nachname …')}
          emptyText={tx('Es gibt keine angefragte oder bestätigte Buchung.')}
        />
      </WizardStep>
      <WizardStep label={tx('Termin')} description={tx('Welcher Termin gehört zu dieser Buchung? Er wird wieder frei.')}>
        <EntitySelectStep
          {...flow.picks.freie_termine.select}
          {...flow.pick('freie_termine')}
          searchPlaceholder={tx('Termin suchen …')}
        />
      </WizardStep>
      <WizardStep label={tx('Prüfen')} description={tx('Stimmt alles? Dann sage die Buchung ab.')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            confirmLabel={tx('Buchung absagen')}
            whatHappensNext={tx('Die Buchung steht danach auf „Abgesagt“ und der Termin ist wieder frei.')}
          />
        )}
      </WizardStep>
      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          undo={flow.undo}
          whatHappensNext={tx('Der Termin kann jetzt wieder gebucht werden.')}
          next={[
            { label: tx('Buchung bestätigen'), href: '#/intents/buchung-bestaetigen' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
