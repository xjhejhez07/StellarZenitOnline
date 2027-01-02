import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";
import type { AreaTargeting, CastingStatus, MonsterStatus, PlayerStatus } from "../App";
import combatSkills from "../combatSkills";
import playerStatusFrameUrl from "../assets/player-status-frame-new.png";
import SkillTreePanel, { type SkillBarAssignment } from "./SkillTreePanel";

interface GameHUDProps {
  status: PlayerStatus;
  menuOpen: boolean;
  selectedMonster: MonsterStatus | null;
  casting: CastingStatus | null;
  areaTargeting: AreaTargeting | null;
  onSkillUse: (skill: number, skillName: string) => boolean;
  onCancelAreaTargeting: () => void;
  onMonsterDeselect: () => void;
  onMenuToggle: () => void;
}

interface SkillBarAbility {
  key: string;
  icon: string;
  name: string;
  sprite: number;
  cooldown: number;
  targeting?: "area";
}

type SkillBarName = "primary" | "secondary";
type SkillBarSlots = (SkillBarAbility | null)[];

interface SkillBarSlotDrag {
  bar: SkillBarName;
  slotIndex: number;
}

const skills = [
  ...combatSkills,
  { key: "8", icon: "➤", name: "Quick Item", sprite: 8, cooldown: 0 },
];

const quickSkills = [
  { key: "f1", skill: 1 },
  { key: "f2", skill: 2 },
  { key: "f3", skill: 3 },
  { key: "f4", skill: 4 },
  { key: "f5", skill: 5 },
  { key: "f6", skill: 6 },
  { key: "V", skill: 7 },
  { key: "T", skill: 8 },
];

const initialSkillBar: SkillBarSlots = combatSkills.map((skill) => ({ ...skill }));
const initialSecondarySkillBar: SkillBarSlots = [
  ...combatSkills.map((skill) => ({ ...skill })),
  { ...skills[7] },
];

const utilities = [
  ["🧙", "Character"],
  ["🎒", "Inventory"],
  ["🗺️", "World map"],
  ["📜", "Journal"],
];

function MiniMap({ position }: { position: [number, number] }) {
  const [zoom, setZoom] = useState(1);
  const mapX = (x: number) => Math.max(8, Math.min(92, 50 + x * 0.36));
  const mapY = (z: number) => Math.max(8, Math.min(92, 50 + z * 0.36));

  return (
    <div className="minimap" aria-label="World minimap">
      <div className="minimap-world" style={{ transform: `scale(${zoom})` }}>
        <div className="map-contours" />
        <div className="map-river" />
        <div className="map-trail trail-one" />
        <div className="map-trail trail-two" />
        <span
          className="map-marker map-village"
          style={{ left: `${mapX(0)}%`, top: `${mapY(58)}%` }}
        >
          V
        </span>
        <span
          className="map-marker map-quest"
          style={{ left: `${mapX(-55)}%`, top: `${mapY(-15)}%` }}
        >
          !
        </span>
        <span
          className="map-marker map-ruins"
          style={{ left: `${mapX(0)}%`, top: `${mapY(-58)}%` }}
        >
          A
        </span>
        <span
          className="map-player"
          style={{
            left: `${mapX(position[0])}%`,
            top: `${mapY(position[1])}%`,
          }}
        />
      </div>
      <span className="map-north">N</span>
      <div className="map-controls">
        <button
          type="button"
          aria-label="Zoom minimap in"
          onClick={() => setZoom((current) => Math.min(1.4, current + 0.1))}
        >
          +
        </button>
        <button
          type="button"
          aria-label="Zoom minimap out"
          onClick={() => setZoom((current) => Math.max(0.8, current - 0.1))}
        >
          −
        </button>
      </div>
    </div>
  );
}

export default function GameHUD({
  status,
  menuOpen,
  selectedMonster,
  casting,
  areaTargeting,
  onSkillUse,
  onCancelAreaTargeting,
  onMonsterDeselect,
  onMenuToggle,
}: GameHUDProps) {
  const [skillBar, setSkillBar] = useState(initialSkillBar);
  const [secondarySkillBar, setSecondarySkillBar] = useState(initialSecondarySkillBar);
  const [assigningSkill, setAssigningSkill] = useState<SkillBarAssignment | null>(null);
  const [draggingSkill, setDraggingSkill] = useState<SkillBarAssignment | null>(null);
  const [draggingSkillBarSlot, setDraggingSkillBarSlot] = useState<SkillBarSlotDrag | null>(null);
  const cooldownEndsAt = useRef<Record<number, number>>({});
  const [cooldownRemaining, setCooldownRemaining] = useState<
    Record<number, number>
  >({});
  const [chatInput, setChatInput] = useState("");
  const [characterOpen, setCharacterOpen] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [inventoryCategory, setInventoryCategory] = useState("All");
  const [skillPanelOpen, setSkillPanelOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState([
    { channel: "System", text: "Welcome to the frontier." },
    { channel: "World", text: "New lands await beyond the plains." },
  ]);
  const currentTime = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());
  const areaTargetSkillName = areaTargeting
    ? areaTargeting.skillName
    : "";

  const startCooldown = useCallback((ability: SkillBarAbility) => {
    cooldownEndsAt.current[ability.sprite] = Date.now() + ability.cooldown * 1000;
    setCooldownRemaining((current) => ({
      ...current,
      [ability.sprite]: ability.cooldown,
    }));
  }, []);

  const activateSkill = useCallback(
    (ability: SkillBarAbility) => {
      if (casting) return;
      if (
        !ability.cooldown ||
        (cooldownEndsAt.current[ability.sprite] ?? 0) > Date.now()
      )
        return;

      if (ability.targeting === "area") {
        onSkillUse(ability.sprite, ability.name);
        return;
      }
      if (!onSkillUse(ability.sprite, ability.name)) return;
    },
    [casting, onSkillUse],
  );

  useEffect(() => {
    if (!casting) return;
    const ability = combatSkills.find((skill) => skill.sprite === casting.skill);
    if (ability) startCooldown(ability);
  }, [casting, startCooldown]);

  const cancelTargeting = useCallback(() => {
    onCancelAreaTargeting();
  }, [onCancelAreaTargeting]);

  const getSkillBar = (bar: SkillBarName) => bar === "primary" ? skillBar : secondarySkillBar;
  const updateSkillBar = (bar: SkillBarName, update: (current: SkillBarSlots) => SkillBarSlots) => {
    if (bar === "primary") setSkillBar(update);
    else setSecondarySkillBar(update);
  };
  const getSlotKey = (bar: SkillBarName, slotIndex: number) => (
    bar === "primary" ? String(slotIndex + 1) : quickSkills[slotIndex].key
  );
  const draggedBarAbility = draggingSkillBarSlot
    ? getSkillBar(draggingSkillBarSlot.bar)[draggingSkillBarSlot.slotIndex]
    : null;

  const assignSkillToSlot = (bar: SkillBarName, slotIndex: number, assignment: SkillBarAssignment) => {
    const ability = combatSkills.find((skill) => skill.sprite === assignment.sprite);
    if (!ability) return;
    updateSkillBar(bar, (current) => current.map((skill, index) => index === slotIndex
      ? { ...ability, ...assignment, key: getSlotKey(bar, index), cooldown: ability.cooldown }
      : skill));
    setAssigningSkill(null);
  };

  const handleSkillDrop = (event: DragEvent<HTMLButtonElement>, targetBar: SkillBarName, targetIndex: number) => {
    const source = draggingSkillBarSlot;
    if (!draggingSkill && !source) return;
    event.preventDefault();
    if (draggingSkill) {
      assignSkillToSlot(targetBar, targetIndex, draggingSkill);
      return;
    }
    if (!source) return;

    const sourceAbility = getSkillBar(source.bar)[source.slotIndex];
    if (!sourceAbility) return;
    if (source.bar !== targetBar) {
      updateSkillBar(targetBar, (current) => current.map((ability, index) => index === targetIndex
        ? { ...sourceAbility, key: getSlotKey(targetBar, index) }
        : ability));
      setDraggingSkillBarSlot(null);
      return;
    }
    if (source.slotIndex === targetIndex) return;

    updateSkillBar(targetBar, (current) => current.map((ability, index) => {
      if (index === source.slotIndex) {
        const movedAbility = current[targetIndex];
        return movedAbility ? { ...movedAbility, key: getSlotKey(targetBar, index) } : null;
      }
      if (index === targetIndex) {
        return { ...sourceAbility, key: getSlotKey(targetBar, index) };
      }
      return ability;
    }));
    setDraggingSkillBarSlot(null);
  };

  const handleSkillRemovalDrop = (event: DragEvent<HTMLButtonElement>) => {
    if (!draggingSkillBarSlot) return;
    event.preventDefault();
    updateSkillBar(draggingSkillBarSlot.bar, (current) => current.map((ability, index) =>
      index === draggingSkillBarSlot.slotIndex ? null : ability));
    setDraggingSkillBarSlot(null);
  };

  useEffect(() => {
    const interval = window.setInterval(() => {
      const now = Date.now();
      const next: Record<number, number> = {};
      for (const [skillKey, endTime] of Object.entries(
        cooldownEndsAt.current,
      )) {
        const remaining = Math.ceil((endTime - now) / 1000);
        if (remaining > 0) next[Number(skillKey)] = remaining;
        else delete cooldownEndsAt.current[Number(skillKey)];
      }

      setCooldownRemaining((current) => {
        const currentKeys = Object.keys(current);
        const nextKeys = Object.keys(next);
        if (
          currentKeys.length === nextKeys.length &&
          currentKeys.every((key) => current[Number(key)] === next[Number(key)])
        ) {
          return current;
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const useSkillFromKey = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey)
        return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
      )
        return;
      if (event.code === "Escape" && areaTargeting) {
        event.preventDefault();
        cancelTargeting();
        return;
      }
      if (event.code === "Escape" && assigningSkill) {
        event.preventDefault();
        setAssigningSkill(null);
        return;
      }
      if (assigningSkill || casting) return;

      const numberedSkill = skillBar.find(
        (ability) => ability?.key && event.code === `Digit${ability.key}`,
      );
      const shortcutSkill = quickSkills.find(
        ({ key }) => event.code === (key.startsWith("f") ? key.toUpperCase() : `Key${key}`),
      );
      const quickAbility = shortcutSkill
        ? secondarySkillBar[shortcutSkill.skill - 1] ?? undefined
        : undefined;
      const ability = numberedSkill ?? quickAbility;
      if (!ability || ability.sprite === 8) return;

      event.preventDefault();
      activateSkill(ability);
    };

    window.addEventListener("keydown", useSkillFromKey);
    return () => window.removeEventListener("keydown", useSkillFromKey);
  }, [activateSkill, areaTargeting, assigningSkill, cancelTargeting, casting, secondarySkillBar, skillBar]);

  const sendChat = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const message = chatInput.trim();
    if (!message) return;
    setChatMessages((messages) => [
      ...messages.slice(-3),
      { channel: "You", text: message },
    ]);
    setChatInput("");
  };

  return (
    <div className="hud">
      <div className="hud-top-left">
        <section className="player-card">
          <img
            className="player-status-frame"
            src={playerStatusFrameUrl}
            alt=""
          />
          <div className="portrait">
            <span
              className="portrait-character"
              aria-label="Character portrait"
            >
              <i className="portrait-hair" />
              <i className="portrait-face" />
              <i className="portrait-collar" />
            </span>
            <small>LV {status.level}</small>
          </div>
          <div className="character-bars">
            <div className="character-heading">
              <strong>DenZCalz</strong>
              <i className="profile-pen">⌕</i>
            </div>
            <div className="resource-row">
              <span className="health-gem">♥</span>
              <div className="resource-track health-track">
                <i
                  className="resource-health"
                  style={{
                    width: `${Math.min(100, (status.health / 960) * 100)}%`,
                  }}
                />
              </div>
              <b>{status.health.toLocaleString()} / 960</b>
            </div>
            <div className="resource-row">
              <span className="mana-gem">◆</span>
              <div className="resource-track mana-track">
                <i
                  className="resource-mana"
                  style={{ width: `${status.stamina}%` }}
                />
              </div>
              <b>{status.stamina} / 100</b>
            </div>
            <div className="player-rewards">
              {["✚", "✦", "❄", "✹"].map((icon, index) => (
                <span className={`reward-badge reward-${index}`} key={icon}>
                  {icon}
                </span>
              ))}
            </div>
          </div>
        </section>
      </div>
      {selectedMonster && (
        <section
          className="monster-target-card"
          role="status"
          aria-label={`Target ${selectedMonster.name}`}
        >
          <div className="monster-target-heading">
            <strong>{selectedMonster.name}</strong>
            <span>Lv. {selectedMonster.level}</span>
            <button
              type="button"
              className="monster-target-close"
              onClick={onMonsterDeselect}
              aria-label="Clear target"
            >
              ×
            </button>
          </div>
          <div
            className="monster-target-health"
            role="progressbar"
            aria-label="Monster health"
            aria-valuemin={0}
            aria-valuemax={selectedMonster.maxHealth}
            aria-valuenow={selectedMonster.health}
          >
            <i
              style={{
                width: `${Math.min(100, (selectedMonster.health / selectedMonster.maxHealth) * 100)}%`,
              }}
            />
            <b>
              {selectedMonster.health} / {selectedMonster.maxHealth}
            </b>
          </div>
        </section>
      )}

      <div className="top-right-hud">
        <div className="world-status">
          <span className="world-clock">
            <i>☼</i> {currentTime}
          </span>
          <section className="zone-banner">
            <strong>{status.region.toUpperCase()}</strong>
            <span>{status.discoveredRegions} REGIONS DISCOVERED</span>
          </section>
        </div>
        <nav className="top-utilities" aria-label="Game shortcuts">
          {utilities.map(([icon, label]) => (
            <button
              type="button"
              key={label}
              title={label}
              aria-label={label}
              aria-pressed={label === "Inventory" ? inventoryOpen : undefined}
              onClick={
                label === "Inventory"
                  ? () => setInventoryOpen((open) => !open)
                  : label === "Character"
                    ? () => setCharacterOpen(true)
                    : undefined
              }
            >
              {icon}
            </button>
          ))}
          <button
            type="button"
            className="utility-menu"
            onClick={onMenuToggle}
            aria-label="Open game menu"
            aria-expanded={menuOpen}
          >
            <span />
            <span />
            <span />
          </button>
        </nav>
        <section className="world-map-panel">
          <MiniMap position={status.position} />
          <div className="map-caption">
            <strong>{status.region}</strong>
            <span>
              SECTOR{" "}
              {Math.floor(
                Math.abs(status.position[0] + status.position[1]) / 64,
              ) + 1}
            </span>
          </div>
        </section>
        <aside className="quest-tracker" aria-label="Active quests">
          <section className="quest-card">
            <div className="quest-heading">
              <span>✦</span> MAIN QUEST <b>⌃</b>
            </div>
            <strong>Echoes Beyond the Sky</strong>
            <span>Investigate the ancient ruins</span>
            <div className="quest-step">
              <i /> Explore the frontier <b>0/1</b>
            </div>
          </section>
          <section className="quest-card daily-quest">
            <div className="quest-heading">
              <span>✧</span> DAILY QUEST <b>⌃</b>
            </div>
            <strong>Frontier Patrol</strong>
            <span>Visit three landmarks</span>
            <div className="quest-step">
              <i /> Discover new areas <b>0/3</b>
            </div>
          </section>
        </aside>
      </div>

      <aside className="chat-panel">
        <nav className="chat-tabs" aria-label="Chat channels">
          <button type="button" className="active">
            All
          </button>
          <button type="button">Party</button>
          <button type="button">Guild</button>
          <button type="button">System</button>
        </nav>
        <div className="chat-feed" aria-live="polite">
          {chatMessages.map((message, index) => (
            <p key={`${message.channel}-${index}`}>
              <b>{message.channel}</b>
              <span>{message.text}</span>
            </p>
          ))}
        </div>
        <form className="chat-compose" onSubmit={sendChat}>
          <span>WORLD</span>
          <input
            value={chatInput}
            onChange={(event) => setChatInput(event.target.value)}
            placeholder="Press Enter to chat..."
            aria-label="Chat message"
          />
          <button type="submit">SEND</button>
        </form>
      </aside>

      <nav className={`skill-bar${draggingSkill || draggingSkillBarSlot !== null ? " is-skill-dragging" : ""}`} aria-label="Abilities">
        <button
          type="button"
          className="potion-slot potion-left"
          title="Healing potion"
          aria-label="Healing potion, key F1"
        >
          <span>+</span>
          <kbd>F1</kbd>
        </button>
        <div className="skill-rows">
          <div className="skill-row skill-row-primary">
            {skillBar.map((ability, slotIndex) => {
              const remaining = ability ? cooldownRemaining[ability.sprite] ?? 0 : 0;
              return (
                <button
                  type="button"
                  key={slotIndex}
                  className={`${assigningSkill ? "is-assignment-target " : ""}${draggingSkill || draggingSkillBarSlot ? "is-skill-drop-target " : ""}${remaining > 0 ? "is-cooling-down" : ""}` || undefined}
                  title={
                    casting
                      ? `Casting ${casting.skillName}`
                      : assigningSkill
                      ? `Replace slot ${slotIndex + 1} with ${assigningSkill.name}`
                      : !ability
                        ? `Empty slot ${slotIndex + 1}`
                        : remaining > 0
                        ? `${ability.name} ready in ${remaining}s`
                        : `${ability.name} (${ability.cooldown}s cooldown)`
                  }
                  aria-label={assigningSkill
                    ? `Replace slot ${slotIndex + 1} with ${assigningSkill.name}`
                    : !ability
                      ? `Empty skill slot ${slotIndex + 1}`
                      : `${ability.name}, key ${slotIndex + 1}${casting ? `, unavailable while casting ${casting.skillName}` : remaining > 0 ? `, cooldown ${remaining} seconds` : ""}`}
                  aria-disabled={casting !== null || (remaining > 0 && !assigningSkill)}
                  disabled={casting !== null || (!ability && !assigningSkill && !draggingSkill && draggingSkillBarSlot === null)}
                  draggable={Boolean(ability) && !assigningSkill && !draggingSkill}
                  onDragStart={(event) => {
                    if (!ability) return;
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", `skill-bar-${slotIndex}`);
                    setDraggingSkillBarSlot({ bar: "primary", slotIndex });
                  }}
                  onDragEnd={() => setDraggingSkillBarSlot(null)}
                  onDragOver={(event) => {
                    if (!draggingSkill && draggingSkillBarSlot === null) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = draggingSkill || draggingSkillBarSlot?.bar !== "primary"
                      ? "copy"
                      : "move";
                  }}
                  onDrop={(event) => handleSkillDrop(event, "primary", slotIndex)}
                  onClick={() => {
                    if (casting) return;
                    if (assigningSkill) {
                      assignSkillToSlot("primary", slotIndex, assigningSkill);
                    } else if (ability) {
                      activateSkill(ability);
                    }
                  }}
                >
                  {ability
                    ? <span className={`skill-icon skill-${ability.sprite}`}>{ability.icon}</span>
                    : <span className="skill-empty-slot" aria-hidden="true">+</span>}
                  {ability && remaining > 0 && (
                    <span className="skill-cooldown-overlay" aria-hidden="true">
                      {remaining}
                    </span>
                  )}
                  <kbd>{slotIndex + 1}</kbd>
                </button>
              );
            })}
          </div>
          <div className="skill-row skill-row-secondary">
            {quickSkills.map(({ key, skill }) => {
              const slotIndex = skill - 1;
              const ability = secondarySkillBar[slotIndex];
              const remaining = ability ? cooldownRemaining[ability.sprite] ?? 0 : 0;

              return (
                <button
                  type="button"
                  key={key}
                  className={`${assigningSkill ? "is-assignment-target " : ""}${draggingSkill || draggingSkillBarSlot ? "is-skill-drop-target " : ""}${remaining > 0 ? "is-cooling-down" : ""}` || undefined}
                  title={
                    assigningSkill
                      ? `Replace ${key} slot with ${assigningSkill.name}`
                      : !ability
                        ? `Empty slot ${key}`
                        : remaining > 0
                          ? `${ability.name} ready in ${remaining}s`
                          : ability.cooldown
                            ? `${ability.name} (${ability.cooldown}s cooldown)`
                            : ability.name
                  }
                  aria-label={assigningSkill
                    ? `Replace ${key} slot with ${assigningSkill.name}`
                    : !ability
                      ? `Empty skill slot ${key}`
                      : `${ability.name}, key ${key}${casting ? `, unavailable while casting ${casting.skillName}` : remaining > 0 ? `, cooldown ${remaining} seconds` : ""}`}
                  aria-disabled={casting !== null || (remaining > 0 && !assigningSkill)}
                  disabled={casting !== null || (!ability && !assigningSkill && !draggingSkill && draggingSkillBarSlot === null)}
                  draggable={Boolean(ability) && !assigningSkill && !draggingSkill}
                  onDragStart={(event) => {
                    if (!ability) return;
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", `secondary-skill-bar-${slotIndex}`);
                    setDraggingSkillBarSlot({ bar: "secondary", slotIndex });
                  }}
                  onDragEnd={() => setDraggingSkillBarSlot(null)}
                  onDragOver={(event) => {
                    if (!draggingSkill && draggingSkillBarSlot === null) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = draggingSkill || draggingSkillBarSlot?.bar !== "secondary"
                      ? "copy"
                      : "move";
                  }}
                  onDrop={(event) => handleSkillDrop(event, "secondary", slotIndex)}
                  onClick={() => {
                    if (casting) return;
                    if (assigningSkill) {
                      assignSkillToSlot("secondary", slotIndex, assigningSkill);
                    } else if (ability) {
                      activateSkill(ability);
                    }
                  }}
                >
                  {ability
                    ? <span className={`skill-icon skill-${ability.sprite}`}>{ability.icon}</span>
                    : <span className="skill-empty-slot" aria-hidden="true">+</span>}
                  {ability && remaining > 0 && (
                    <span className="skill-cooldown-overlay" aria-hidden="true">
                      {remaining}
                    </span>
                  )}
                  <kbd>{key}</kbd>
                </button>
              );
            })}
          </div>
        </div>
        <button
          type="button"
          className="potion-slot potion-right"
          title="Mana potion"
          aria-label="Mana potion, key F2"
        >
          <span>+</span>
          <kbd>F2</kbd>
        </button>
        {draggedBarAbility && (
          <button
            type="button"
            className="skill-remove-drop-target"
            aria-label={`Remove ${draggedBarAbility.name} from skill bar`}
            title="Drop here to remove from skill bar"
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
            }}
            onDrop={handleSkillRemovalDrop}
          >
            <span aria-hidden="true">×</span>
            <small>REMOVE</small>
          </button>
        )}
        <button
          type="button"
          className="auto-slot"
          title="Auto battle"
          aria-label="Auto battle"
        >
          AUTO
        </button>
      </nav>
      {assigningSkill && (
        <div className="skill-assignment-prompt" role="status">
          <span>Choose a skill-bar slot for {assigningSkill.name}</span>
          <button type="button" onClick={() => setAssigningSkill(null)}>Cancel</button>
        </div>
      )}
      {areaTargeting && (
        <div className="area-target-prompt" role="status">
          Click the ground to place {areaTargetSkillName} · Esc to cancel
        </div>
      )}
      {casting && (
        <div
          className="casting-hud"
          role="status"
          aria-label={`Casting ${casting.skillName}`}
        >
          <strong>{casting.skillName}</strong>
          <span className="casting-progress-track">
            <i
              key={casting.sequence}
              style={{ animationDuration: `${casting.duration}s` }}
            />
          </span>
        </div>
      )}

      <nav
        className="bottom-utilities bottom-utilities-left"
        aria-label="Character shortcuts"
      >
        {[
          ["♟", "Character"],
          ["▣", "Inventory"],
          ["▤", "Journal"],
        ].map(([icon, label]) => (
          <button
            type="button"
            key={label}
            title={label}
            onClick={
              label === "Inventory"
                ? () => setInventoryOpen((open) => !open)
                : label === "Character"
                  ? () => setCharacterOpen(true)
                  : undefined
            }
          >
            <span>{icon}</span>
            <small>{label}</small>
          </button>
        ))}
      </nav>

      <nav className="bottom-utilities" aria-label="Game menu">
        {[
          ["◈", "Items"],
          ["✧", "Skills"],
          ["☰", "Quests"],
          ["⚙", "Options"],
        ].map(([icon, label]) => (
          <button
            type="button"
            key={label}
            title={label}
            onClick={
              label === "Items"
                ? () => setInventoryOpen((open) => !open)
                : label === "Skills"
                  ? () => setSkillPanelOpen(true)
                  : label === "Options"
                    ? onMenuToggle
                    : undefined
            }
          >
            <span>{icon}</span>
            <small>{label}</small>
          </button>
        ))}
      </nav>

      {menuOpen && (
        <aside className="quick-menu">
          {[
            {
              icon: "🎒",
              label: "Inventory",
              action: () => {
                setInventoryOpen(true);
                onMenuToggle();
              },
            },
            {
              icon: "🧙",
              label: "Character",
              action: () => {
                setCharacterOpen(true);
                onMenuToggle();
              },
            },
            {
              icon: "✨",
              label: "Skills",
              action: () => {
                setSkillPanelOpen(true);
                onMenuToggle();
              },
            },
            { icon: "📜", label: "Quests", action: onMenuToggle },
            { icon: "🗺️", label: "World map", action: onMenuToggle },
            { icon: "⚙️", label: "Settings", action: onMenuToggle },
          ].map(({ icon, label, action }) => (
            <button type="button" key={label} onClick={action}>
              <span className="quick-menu-icon">{icon}</span>
              <span>{label}</span>
            </button>
          ))}
        </aside>
      )}

      {characterOpen && (
        <>
          <button
            type="button"
            className="character-status-backdrop"
            aria-label="Close character status"
            onClick={() => setCharacterOpen(false)}
          />
          <aside
            className="character-status-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Character status"
          >
            <header className="character-status-header">
              <strong>Character Info</strong>
              <button
                type="button"
                onClick={() => setCharacterOpen(false)}
                aria-label="Close character status"
              >
                ×
              </button>
            </header>

            <div className="character-status-body">
              <div className="character-summary-row">
                <label>Name</label>
                <div className="character-summary-field">DenZCalz</div>
                <label>Clan</label>
                <div className="character-summary-field" />
              </div>
              <div className="character-summary-row character-summary-second">
                <label>Lv.</label>
                <div className="character-summary-field character-level">
                  {status.level}
                </div>
                <label>Job</label>
                <div className="character-summary-field" />
                <label>Visitor</label>
                <div className="character-summary-field" />
                <label>Soulmate</label>
                <div className="character-summary-field" />
              </div>

              <div className="character-resource-column">
                {[
                  ["EXP", "exp", `${status.xp}%`, status.xp],
                  ["HP", "hp", "842 / 960", 87],
                  ["MP", "mp", "96 / 100", 96],
                  ["STA", "sta", "96 / 100", 96],
                ].map(([label, type, value, percent]) => (
                  <div className="character-resource-row" key={String(label)}>
                    <b className={`character-resource-label resource-${type}`}>
                      {label}
                    </b>
                    <div className={`character-resource-track track-${type}`}>
                      <i style={{ width: `${percent}%` }} />
                    </div>
                    <span className="character-resource-value">{value}</span>
                  </div>
                ))}
              </div>

              <div className="character-currency-column">
                <div>
                  <span className="status-currency status-currency-gold">
                    ●
                  </span>
                  <b />
                </div>
                <div>
                  <span className="status-currency status-currency-star">
                    ★
                  </span>
                  <b />
                </div>
                <div>
                  <span className="status-currency status-currency-blue">
                    P
                  </span>
                  <b />
                </div>
              </div>

              <div className="character-stats-actions">
                <button
                  type="button"
                  className="character-stat-action character-action-stats"
                >
                  Stats
                </button>
                <button
                  type="button"
                  className="character-stat-action character-action-practice"
                >
                  Practice
                </button>
              </div>

              <div className="character-stat-grid">
                <div className="character-primary-stats">
                  {[
                    ["STR", 3],
                    ["DEX", 3],
                    ["INT", 3],
                    ["CON", 3],
                    ["CHA", 2],
                    ["SEN", 2],
                  ].map(([name, value]) => (
                    <div className="character-primary-stat" key={String(name)}>
                      <b>{value}</b>
                      <button type="button" aria-label={`Increase ${name}`}>
                        +
                      </button>
                      <strong>{name}</strong>
                      <span />
                    </div>
                  ))}
                  <div className="character-primary-stat character-stat-guild">
                    <span className="guild-mark">✥</span>
                    <span />
                  </div>
                </div>

                <div className="character-derived-stats">
                  {[
                    "Attack",
                    "Hit Rate",
                    "Critical",
                    "Atk Speed",
                    "MP Cost",
                    "HP Recovery",
                    "Cast Speed",
                  ].map((name) => (
                    <div className="character-derived-stat" key={name}>
                      <strong>{name}</strong>
                      <span />
                    </div>
                  ))}
                </div>

                <div className="character-derived-stats character-derived-stats-right">
                  {[
                    "Defense",
                    "Magic Defense",
                    "Dodge Rate",
                    "Move Speed",
                    "Summon Gauge",
                    "HP Recovery",
                    "Cooldown",
                  ].map((name) => (
                    <div className="character-derived-stat" key={name}>
                      <strong>{name}</strong>
                      <span />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        </>
      )}

      {inventoryOpen && (
        <>
          <button
            type="button"
            className="inventory-backdrop"
            aria-label="Close inventory"
            onClick={() => setInventoryOpen(false)}
          />
          <aside
            className="inventory-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Inventory"
          >
            <header className="inventory-panel-header">
              <div className="inventory-title">
                <span className="inventory-title-gem">◆</span>
                <strong>Inventory</strong>
              </div>
              <nav className="inventory-tabs" aria-label="Inventory categories">
                {["All", "Equipment", "Consumables", "Materials", "Other"].map(
                  (category) => (
                    <button
                      type="button"
                      key={category}
                      className={inventoryCategory === category ? "active" : ""}
                      onClick={() => setInventoryCategory(category)}
                    >
                      {category}
                    </button>
                  ),
                )}
              </nav>
              <button
                className="inventory-close"
                type="button"
                onClick={() => setInventoryOpen(false)}
                aria-label="Close inventory"
              >
                ×
              </button>
            </header>
            <div className="inventory-panel-body">
              <aside className="inventory-side-nav" aria-label="Character menu">
                {[
                  ["♜", "Inventory"],
                  ["♟", "Character"],
                  ["✦", "Skills"],
                  ["◆", "Quests"],
                  ["⬡", "Map"],
                  ["⚙", "Settings"],
                ].map(([icon, label]) => (
                  <button
                    type="button"
                    key={label}
                    className={label === "Inventory" ? "active" : ""}
                  >
                    <span>{icon}</span>
                    <small>{label}</small>
                  </button>
                ))}
              </aside>
              <section className="inventory-character">
                <nav className="equipment-tools" aria-label="Equipment tools">
                  <button type="button" title="Preview">
                    ◉
                  </button>
                  <button type="button" title="Rotate">
                    ↻
                  </button>
                </nav>
                <div className="character-equipment equipment-left">
                  {["♜", "◉", "◆"].map((icon, index) => (
                    <button
                      type="button"
                      key={index}
                      className={`equipment-slot slot-${index}`}
                    >
                      {icon}
                    </button>
                  ))}
                </div>
                <div className="character-equipment equipment-right">
                  {["⌁", "◉", "♢", "✦"].map((icon, index) => (
                    <button
                      type="button"
                      key={index}
                      className={`equipment-slot right-slot-${index}`}
                    >
                      {icon}
                    </button>
                  ))}
                </div>
                <div
                  className="inventory-avatar"
                  aria-label="Equipped character preview"
                >
                  <span className="avatar-wing wing-left">◆</span>
                  <div className="avatar-core">
                    <span className="avatar-head" />
                    <span className="avatar-torso" />
                    <span className="avatar-cape" />
                    <span className="avatar-leg leg-left" />
                    <span className="avatar-leg leg-right" />
                  </div>
                  <span className="avatar-wing wing-right">◆</span>
                  <span className="avatar-ring ring-one" />
                  <span className="avatar-ring ring-two" />
                </div>
                <div className="inventory-character-name">
                  <strong>KAEL</strong>
                  <span>Level {status.level}</span>
                </div>
              </section>
              <section className="inventory-bag">
                <div className="bag-grid" aria-label="Inventory items">
                  {[
                    ["●", "99", "red"],
                    ["●", "99", "blue"],
                    ["●", "57", "violet"],
                    ["●", "12", "amber"],
                    ["◆", "12", "cyan"],
                    ["◆", "48", "cyan"],
                    ["◆", "32", "pink"],
                    ["◆", "22", "red"],
                    ["◆", "21", "green"],
                    ["◆", "18", "blue"],
                    ["▣", "9", "gold"],
                    ["▣", "9", "blue"],
                    ["▣", "9", "violet"],
                    ["▣", "9", "gold"],
                    ["✦", "6", "gold"],
                    ["▤", "15", "gold"],
                    ["⚿", "7", "gold"],
                    ["●", "3", "orange"],
                    ["⬟", "2", "gold"],
                    ["◆", "1", "violet"],
                  ].map(([icon, count, color], index) => (
                    <button
                      type="button"
                      className={`bag-slot item-${color}`}
                      key={index}
                    >
                      <span>{icon}</span>
                      {count && <b>{count}</b>}
                    </button>
                  ))}
                  {Array.from({ length: 10 }).map((_, index) => (
                    <button
                      type="button"
                      className="bag-slot empty"
                      key={`empty-${index}`}
                      aria-label="Empty inventory slot"
                    />
                  ))}
                </div>
              </section>
            </div>
            <footer className="inventory-footer">
              <div className="inventory-currency">
                <span className="coin-gold">●</span>
                <strong>2,583,760</strong>
                <span className="coin-blue">◆</span>
                <strong>24,860</strong>
                <button type="button" aria-label="Add currency">
                  +
                </button>
              </div>
              <div className="inventory-weight">
                <span>▰</span>
                <strong>120 / 200</strong>
                <button type="button" aria-label="Trash inventory items">
                  ♜
                </button>
              </div>
            </footer>
          </aside>
        </>
      )}

      <div className="hud-xp-track" aria-label={`Experience ${status.xp}%`}>
        <span>EXP {status.xp}%</span>
        <div>
          <i style={{ width: `${status.xp}%` }} />
        </div>
      </div>

      <SkillTreePanel
        open={skillPanelOpen}
        characterLevel={status.level}
        onClose={() => setSkillPanelOpen(false)}
        onSkillDragChange={setDraggingSkill}
        onAssignSkill={(skill) => {
          setAssigningSkill(skill);
          setSkillPanelOpen(false);
        }}
      />
    </div>
  );
}
