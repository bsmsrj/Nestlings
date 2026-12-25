import './gym.css';
import React from 'react';
import {
  CatchResolution,
  SPECIES_BY_ID,
  ELEMENTS_BY_ID,
  CHARACTERS_BY_ID,
  STAT_ORDER,
  STAT_COLORS,
  computePetStats,
} from '../core/rules';
import { Pet3DPreview } from './Pet3DPreview';

interface CatchRevealModalProps {
  isTouchDevice?: boolean;
  resolution: CatchResolution;
  speciesHistory: ('Perfect' | 'Good' | 'Fail')[];
  onContinue: () => void;
  onTrain: () => void;
  onOpenEncyclopedia: () => void;
}

export const CatchRevealModal: React.FC<CatchRevealModalProps> = ({
  resolution,
  speciesHistory,
  onContinue,
  onTrain,
  onOpenEncyclopedia,
  isTouchDevice = false,
}) => {
  // A catch can finish directly under a finger. Ignore the synthesized click from its release.
  const pressed = React.useRef<Element | null>(null);
  const pet = resolution.pet;
  if (!pet) return null;

  const species = SPECIES_BY_ID[pet.species];
  const elementCfg = ELEMENTS_BY_ID[pet.element];
  const charCfg = CHARACTERS_BY_ID[pet.character] || CHARACTERS_BY_ID.Hardy;
  const stats = computePetStats(pet.species, pet.character, pet.variant);
  const isRoyal = pet.variant === 'Royal';
  const recentFive = Array.isArray(speciesHistory) ? speciesHistory.slice(-5) : [];

  return (
    <div className="new-friend">
      <section
        onPointerDownCapture={(event) => {
          pressed.current = (event.target as Element).closest('button');
        }}
        onPointerCancelCapture={() => {
          pressed.current = null;
        }}
        onClickCapture={(event) => {
          const target = (event.target as Element).closest('button');
          if (event.detail > 0 && target && target !== pressed.current) event.stopPropagation();
          pressed.current = null;
        }}
        className="catch-sheet"
        role="dialog"
        aria-label="New companion"
        aria-modal="true"
      >
        <div className="catch-art" data-grade={resolution.quality}>
          {resolution.quality === 'Perfect' && (
            <div className="catch-sparkles" aria-hidden="true">
              {Array.from({ length: 12 }, (_, i) => {
                const angle = (i * Math.PI) / 6;
                return (
                  <i
                    key={i}
                    style={{
                      left: 50 + 38 * Math.cos(angle) + '%',
                      top: 50 + 33 * Math.sin(angle) + '%',
                      animationDelay: i * 0.046 + 's',
                    }}
                  >
                    ✦
                  </i>
                );
              })}
            </div>
          )}
          <div className="quality">
            {resolution.quality === 'Perfect' ? '✦ Perfect catch ✦' : 'Good catch'}
          </div>
          <Pet3DPreview
            species={pet.species}
            eyeColour={pet.eyeColour}
            eyeColour2={pet.eyeColour2}
            variant={pet.variant}
            animationMode="idle"
            className="catch-portrait"
          />
          <small>{isTouchDevice ? 'Swipe' : 'Drag'} to turn</small>
        </div>
        <div className="catch-profile">
          <span>
            {resolution.isFirstSpeciesUnlock ? 'New journal entry' : 'New companion'} ·{' '}
            {pet.gender === 'female' ? 'Female' : 'Male'}
          </span>
          <h2>
            {isRoyal ? 'Royal ' : ''}
            {species.name} Caught!
          </h2>
          <p>{species.subtitle}</p>
          <div className="catch-traits">
            <b>
              {elementCfg.id}
              {resolution.isNewElementUnlock ? ' ✧' : ''}
            </b>
            <b>{elementCfg.eyeColourLabel} eyes</b>
            <b>
              {charCfg.id}
              {resolution.isNewCharacterUnlock ? ' ✧' : ''}
            </b>
          </div>
          <div className="catch-stats">
            {STAT_ORDER.map((id) => (
              <div key={id}>
                <small style={{ color: STAT_COLORS[id].text }}>{id}</small>
                <b>{stats[id].value}</b>
              </div>
            ))}
          </div>
          <small>
            {charCfg.summary}
            {isRoyal ? ' · Royal bonus +5%' : ''}
          </small>
          <div className="recent">
            Last attempts{' '}
            {recentFive.map((res, i) => (
              <span key={i} aria-label={res} title={res}>
                {res === 'Perfect' ? '★' : res === 'Good' ? '✓' : '×'}
              </span>
            ))}
          </div>
          <button className="gym-cta" onClick={onContinue}>
            Continue
          </button>
          <div className="catch-links">
            <button onClick={onOpenEncyclopedia}>Open journal</button>
            <button onClick={onTrain}>Train at NestGym →</button>
          </div>
        </div>
      </section>
    </div>
  );
};
