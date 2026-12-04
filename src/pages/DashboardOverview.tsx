import { useMemo, useState } from 'react';
import { addDays, addMinutes, format, isSameDay, parseISO } from 'date-fns';
import { IconCalendarPlus, IconFileCheck } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import { flowActionFor, countOf } from '@/config/plan';
import type { EnrichedBuchungen } from '@/types/enriched';
import type { FreieTermine } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import { appLabel, dateFnsLocale, tx } from '@/i18n';
import { useClock, gruss, namen } from '@/lib/polish';
import { Button } from '@/components/ui/button';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { CalendarWidget, type CalendarEvent, type CalendarTone } from '@/components/widgets/CalendarWidget';

type Filter = 'all' | 'angefragt' | 'frei';

export default function DashboardOverview({ data }: { data: DashboardData }) {
  const { freieTermine } = data;
  const clock = useClock();
  const [filter, setFilter] = useState<Filter>('all');
  const [therapeutin, setTherapeutin] = useState<string>('all');

  const terminOf = (b: EnrichedBuchungen): FreieTermine | undefined => {
    const id = extractRecordId(b.fields.termin);
    return id ? freieTermine.find(t => t.record_id === id) : undefined;
  };

  // ONE write path for the next workflow step — opens the owning flow.
  const nextStep = (b: EnrichedBuchungen) => {
    const key = b.fields.buchungsstatus?.key;
    if (key === 'angefragt') {
      const go = flowActionFor('buchungen', 'buchungsstatus', b.record_id, 'bestaetigt');
      return go ? { label: tx('Bestätigen'), onClick: go } : undefined;
    }
    if (key === 'bestaetigt') {
      const go = flowActionFor('buchungen', 'buchungsstatus', b.record_id, 'abgesagt');
      return go ? { label: tx('Absagen'), onClick: go } : undefined;
    }
    return undefined;
  };

  const crud = useEntityCrud(data, {
    footer: top => {
      if (top.type !== 'buchungen') return undefined;
      const rec = crud.enriched.buchungen.find(b => b.record_id === (top as any).record?.record_id);
      return rec ? nextStep(rec) : undefined;
    },
  });
  const enrichedBuchungen = crud.enriched.buchungen;

  const active = useMemo(
    () => enrichedBuchungen.filter(b => b.fields.buchungsstatus?.key !== 'abgesagt'),
    [enrichedBuchungen],
  );
  const angefragt = useMemo(
    () => enrichedBuchungen
      .filter(b => b.fields.buchungsstatus?.key === 'angefragt' || !b.fields.buchungsstatus)
      .sort((a, b) => (terminOf(a)?.fields.beginn ?? '').localeCompare(terminOf(b)?.fields.beginn ?? '')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enrichedBuchungen, freieTermine],
  );

  const nowKey = format(clock, "yyyy-MM-dd'T'HH:mm");
  const weekEnd = format(addDays(clock, 7), "yyyy-MM-dd'T'HH:mm");
  const bookedIds = useMemo(
    () => new Set(active.map(b => extractRecordId(b.fields.termin)).filter(Boolean) as string[]),
    [active],
  );
  const freeSlots = useMemo(
    () => freieTermine
      .filter(t => t.fields.terminstatus?.key !== 'gebucht' && !bookedIds.has(t.record_id) && !!t.fields.beginn && t.fields.beginn >= nowKey)
      .sort((a, b) => (a.fields.beginn ?? '').localeCompare(b.fields.beginn ?? '')),
    [freieTermine, bookedIds, nowKey],
  );
  const freeNextWeek = freeSlots.filter(t => (t.fields.beginn ?? '') <= weekEnd);

  const matchesTh = (key?: string) => therapeutin === 'all' || key === therapeutin;
  const durationOf = (t?: FreieTermine) => (t?.fields.dauer?.key === 'minuten_60' ? 60 : 30);

  const events = useMemo<CalendarEvent[]>(() => {
    if (filter === 'frei') {
      return freeSlots
        .filter(t => matchesTh(t.fields.therapeutin?.key))
        .map(t => ({
          id: `termin:${t.record_id}`,
          start: t.fields.beginn!.slice(0, 16),
          end: format(addMinutes(parseISO(t.fields.beginn!), durationOf(t)), "yyyy-MM-dd'T'HH:mm"),
          title: t.fields.behandlungsart?.label ?? tx('Freier Termin'),
          subtitle: t.fields.therapeutin?.label,
          tone: 'success' as CalendarTone,
        }));
    }
    return (filter === 'angefragt' ? angefragt : active)
      .flatMap(b => {
        const t = terminOf(b);
        if (!t?.fields.beginn || !matchesTh(t.fields.therapeutin?.key)) return [];
        const st = b.fields.buchungsstatus?.key;
        return [{
          id: `buchung:${b.record_id}`,
          start: t.fields.beginn.slice(0, 16),
          end: format(addMinutes(parseISO(t.fields.beginn), durationOf(t)), "yyyy-MM-dd'T'HH:mm"),
          title: `${b.fields.vorname ?? ''} ${b.fields.nachname ?? ''}`.trim(),
          subtitle: [t.fields.therapeutin?.label, t.fields.behandlungsart?.label].filter(Boolean).join(' · '),
          tone: (st === 'bestaetigt' ? 'primary' : 'warning') as CalendarTone,
        }];
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, therapeutin, freeSlots, angefragt, active, freieTermine]);

  const openEvent = (ev: CalendarEvent) => {
    const [kind, id] = ev.id.split(':');
    if (kind === 'termin') {
      const t = freieTermine.find(x => x.record_id === id);
      if (t) crud.freieTermine.openDetail(t);
    } else {
      const b = enrichedBuchungen.find(x => x.record_id === id);
      if (b) crud.buchungen.openDetail(b);
    }
  };

  const dayLabel = (s?: string) => (s ? format(parseISO(s), 'EEE dd.MM. HH:mm', { locale: dateFnsLocale() }) : '');
  const todays = active.filter(b => {
    const s = terminOf(b)?.fields.beginn;
    return s ? isSameDay(parseISO(s), clock) : false;
  });
  const fullName = (b: EnrichedBuchungen) => `${b.fields.vorname ?? ''} ${b.fields.nachname ?? ''}`.trim();

  const context = angefragt.length > 0
    ? tx`${namen(angefragt.map(b => b.fields.vorname ?? ''))} warten auf deine Bestätigung — ${countOf('buchungen', angefragt.length, appLabel('buchungen'))} offen.`
    : todays.length > 0
      ? tx`Heute kommen ${namen(todays.map(b => b.fields.vorname ?? ''))}.`
      : tx`Alles bestätigt — ${countOf('freie_termine', freeNextWeek.length, appLabel('freie_termine'))} noch frei in den nächsten 7 Tagen.`;

  const therapeutinnen = [{ key: 'all', label: tx('Alle') }, ...(['therapeutin_1', 'therapeutin_2', 'therapeutin_3'].map(k => ({
    key: k,
    label: freieTermine.find(t => t.fields.therapeutin?.key === k)?.fields.therapeutin?.label ?? k.replace('therapeutin_', 'Therapeutin '),
  })))];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{gruss(clock)}</h1>
          <p className="text-sm text-muted-foreground">{context}</p>
        </div>
        {crud.freieTermine.canWrite && (
          <Button onClick={() => crud.freieTermine.openCreate({ terminstatus: 'frei', dauer: 'minuten_30', ...(therapeutin !== 'all' ? { therapeutin } : {}) })}>
            <IconCalendarPlus size={16} className="shrink-0" />
            <span className="ml-2">{tx('Freie Termine anlegen')}</span>
          </Button>
        )}
      </div>

      <DashboardGrid
        variant="wide"
        kpis={
          <StatStrip>
            <StatStripItem
              title={tx('Zu bestätigen')}
              value={angefragt.length}
              tone={angefragt.length > 0 ? 'warning' : 'default'}
              onClick={() => setFilter(f => (f === 'angefragt' ? 'all' : 'angefragt'))}
              active={filter === 'angefragt'}
            />
            <StatStripItem
              title={tx('Frei in 7 Tagen')}
              value={freeNextWeek.length}
              tone={freeNextWeek.length === 0 ? 'destructive' : 'default'}
              onClick={() => setFilter(f => (f === 'frei' ? 'all' : 'frei'))}
              active={filter === 'frei'}
            />
            <StatStripItem title={tx('Heute')} value={todays.length} tone={todays.length > 0 ? 'primary' : 'default'} />
          </StatStrip>
        }
        primary={
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {therapeutinnen.map(t => (
                <Button
                  key={t.key}
                  size="sm"
                  variant={therapeutin === t.key ? 'default' : 'outline'}
                  onClick={() => setTherapeutin(t.key)}
                >
                  {t.label}
                </Button>
              ))}
            </div>
            <CalendarWidget
              events={events}
              defaultView="week"
              weekDays={5}
              locale={dateFnsLocale()}
              dayStartHour={7}
              dayEndHour={20}
              onEventClick={openEvent}
              onEmptyClick={crud.freieTermine.canWrite
                ? date => crud.freieTermine.openCreate({
                    terminstatus: 'frei',
                    dauer: 'minuten_30',
                    beginn: format(date, "yyyy-MM-dd'T'HH:mm"),
                    ...(therapeutin !== 'all' ? { therapeutin } : {}),
                  })
                : undefined}
            />
          </div>
        }
        aside={
          <>
            <WorkList
              title={tx('Neue Buchungen zum Bestätigen')}
              items={angefragt.map(b => {
                const t = terminOf(b);
                const act = nextStep(b);
                return {
                  id: b.record_id,
                  title: fullName(b),
                  secondLine: (
                    <>
                      <span className="font-medium text-amber-600">{tx('Angefragt')}</span>
                      <span className="text-muted-foreground"> · {dayLabel(t?.fields.beginn)}</span>
                      {b.fields.hat_verordnung && (
                        <span className="text-muted-foreground"> · <IconFileCheck size={12} className="inline" /> {tx('Verordnung')}</span>
                      )}
                    </>
                  ),
                  action: act,
                };
              })}
              onItemClick={id => { const b = enrichedBuchungen.find(x => x.record_id === id); if (b) crud.buchungen.openDetail(b); }}
              empty={{ text: freeSlots[0] ? tx`Alles bestätigt — nächster freier Termin ${dayLabel(freeSlots[0].fields.beginn)}` : tx('Alles bestätigt — lege neue freie Termine an.') }}
            />
            <WorkList
              title={tx('Noch frei in den nächsten 7 Tagen')}
              items={freeNextWeek.map(t => ({
                id: t.record_id,
                title: t.fields.behandlungsart?.label ?? tx('Freier Termin'),
                secondLine: (
                  <>
                    <span className="font-medium text-emerald-600">{dayLabel(t.fields.beginn)}</span>
                    <span className="text-muted-foreground"> · {t.fields.therapeutin?.label} · {t.fields.dauer?.label}</span>
                  </>
                ),
              }))}
              onItemClick={id => { const t = freieTermine.find(x => x.record_id === id); if (t) crud.freieTermine.openDetail(t); }}
              empty={{
                text: tx('Keine freien Termine in den nächsten 7 Tagen.'),
                action: crud.freieTermine.canWrite ? { label: tx('Termine anlegen'), onClick: () => crud.freieTermine.openCreate({ terminstatus: 'frei', dauer: 'minuten_30' }) } : undefined,
              }}
            />
          </>
        }
      />
      {crud.surfaces}
    </div>
  );
}
