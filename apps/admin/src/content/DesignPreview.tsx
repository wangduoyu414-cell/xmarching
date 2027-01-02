import { designChoice } from '@xmarching/community-ui/website-design';
import '@xmarching/community-ui/website-design.css';
import { useI18n } from '../i18n';
import './DesignPreview.css';

export function DesignPreview({ slot, value }: { slot: string; value: string }) {
  const { pick } = useI18n();
  const choice = designChoice(slot, value);
  if (!choice) return null;
  return (
    <div
      className="wc-design"
      data-site-palette={slot === 'design.palette' ? choice.value : undefined}
      data-site-corners={slot === 'design.corners' ? choice.value : undefined}
    >
      {slot === 'design.homeOrder' ? (
        <div className="wc-design-order">
          {pick(choice.label)
            .split(' → ')
            .map((part, i) => (
              <span key={part}>
                <b>{i + 1}</b>
                {part}
              </span>
            ))}
        </div>
      ) : (
        <>
          <div className="wc-design-sample" aria-hidden="true">
            <span />
            <span />
            <i />
          </div>
          <span>{pick(choice.label)}</span>
        </>
      )}
    </div>
  );
}
