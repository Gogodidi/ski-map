import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CircleHelp, ChevronRight, X } from 'lucide-react';
import { closeOnBack } from '../../core/androidBridge.ts';
import { useLocale } from '../i18n.tsx';
import type { SupportedLocale } from '../locales.ts';
import './help.css';

interface HelpText {
  title: string;
  what: string;
  how: string[];
  know: string[];
}

interface HelpCards {
  ui: Record<SupportedLocale, { open: string; how: string; know: string; more: string; close: string }>;
  /** `art` names the pictures `<art>-light.webp` and `<art>-dark.webp` next to the file. */
  cards: Record<string, Record<SupportedLocale, HelpText> & { art?: string }>;
}

// The apps read the same bundled file for their own screens, so the wording exists once
let loaded: Promise<HelpCards> | null = null;
function loadCards(): Promise<HelpCards> {
  loaded ??= fetch('/help/cards.json')
    .then((res) => {
      if (!res.ok) throw new Error(`help/cards.json HTTP ${res.status}`);
      return res.json() as Promise<HelpCards>;
    })
    .catch((error) => {
      loaded = null;
      throw error;
    });
  return loaded;
}

/** The small "?" next to a feature's title. Shows nothing until its text is there. */
export function HelpButton({ topic, more }: { topic: string; more?: string[] }) {
  const locale = useLocale();
  const [cards, setCards] = useState<HelpCards | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let live = true;
    loadCards().then(
      (next) => live && setCards(next),
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);

  const text = cards?.cards[topic]?.[locale];
  if (!cards || !text) return null;

  const close = () => {
    setShown(null);
    ref.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <button
        ref={ref}
        type="button"
        className="help-btn"
        aria-label={cards.ui[locale].open.replace('{title}', text.title)}
        aria-haspopup="dialog"
        onClick={() => setShown(topic)}
      >
        <CircleHelp size={20} strokeWidth={1.9} aria-hidden />
      </button>
      {shown &&
        createPortal(
          <HelpCard
            key={shown}
            cards={cards}
            topic={shown}
            more={shown === topic ? more : undefined}
            onTopic={setShown}
            onClose={close}
          />,
          // Inside the map, so the card also shows while the map is full screen
          ref.current?.closest('.r3d-root') ?? document.body,
        )}
    </>
  );
}

function HelpCard({
  cards,
  topic,
  more,
  onTopic,
  onClose,
}: {
  cards: HelpCards;
  topic: string;
  more?: string[];
  onTopic: (topic: string) => void;
  onClose: () => void;
}) {
  const locale = useLocale();
  const titleId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const ui = cards.ui[locale];
  const card = cards.cards[topic];
  const text = card[locale];

  useEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
    return closeOnBack(() => closeRef.current());
  }, []);

  return (
    <div
      className="help-scrim"
      // React hands these on to the drawer that holds the button, which would start a drag
      onPointerDown={(event) => event.stopPropagation()}
      onPointerMove={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="help-card"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          }
          if (event.key !== 'Tab') return;
          const keys = [...event.currentTarget.querySelectorAll('button')];
          const edge = event.shiftKey ? keys[0] : keys[keys.length - 1];
          if (document.activeElement === edge || document.activeElement === event.currentTarget) {
            event.preventDefault();
            (event.shiftKey ? keys[keys.length - 1] : keys[0]).focus();
          }
        }}
      >
        <div className="help-head">
          <h2 id={titleId}>{text.title}</h2>
          <button type="button" className="help-close" aria-label={ui.close} onClick={onClose}>
            <X size={22} aria-hidden />
          </button>
        </div>
        <div className="help-body">
          {card.art && (
            <picture>
              <source srcSet={`/help/${card.art}-dark.webp`} media="(prefers-color-scheme: dark)" />
              <img src={`/help/${card.art}-light.webp`} alt="" className="help-art" />
            </picture>
          )}
          <p className="help-what">{text.what}</p>
          <h3>{ui.how}</h3>
          <ul>
            {text.how.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <h3>{ui.know}</h3>
          <ul>
            {text.know.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {more && (
            <>
              <h3>{ui.more}</h3>
              <div className="help-more">
                {more.map((id) => (
                  <button key={id} type="button" onClick={() => onTopic(id)}>
                    <span>{cards.cards[id][locale].title}</span>
                    <ChevronRight size={20} aria-hidden />
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
