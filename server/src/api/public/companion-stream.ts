import { Response } from 'express';
import { CompanionTurnDto } from '../../domain/ecosystem/companion.dto';
import { CompanionEventDto } from '../../domain/ecosystem/live.dto';
/** The MOCK streams stored excerpts. Real model token latency is a separate provider acceptance. */
export function streamCompanion(res: Response, turn: CompanionTurnDto) {
  res
    .status(200)
    .set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    });
  res.flushHeaders();
  const send = (event: CompanionEventDto['event'], extra: Partial<CompanionEventDto> = {}) => {
    if (!res.destroyed)
      res.write(
        'event: ' +
          event +
          '\ndata: ' +
          JSON.stringify({
            event,
            sessionId: turn.sessionId,
            requestId: turn.id,
            label: 'AI',
            provider: turn.provider,
            ...extra,
          }) +
          '\n\n',
      );
  };
  send('START');
  for (let at = 0; at < turn.answer.length; at += 120)
    send('DELTA', { text: turn.answer.slice(at, at + 120) });
  send('CITATIONS', { citations: turn.citations });
  if (turn.canHandoff && turn.status !== 'ANSWERED')
    send('HANDOFF', { text: '可将本次对话转交老师' });
  send('DONE');
  res.end();
}
