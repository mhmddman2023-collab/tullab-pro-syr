import { useId } from 'react';

import type { RobotState } from '../services/voiceAssistantIntents';

interface AiRobotIconProps {
  size?: number;
  animated?: boolean;
  state?: RobotState;
  className?: string;
}

// Friendly illustrated 2D TULLAB PRO AI Study Assistant robot character.
// Uses unique SVG gradient IDs (useId) so multiple instances render reliably
// across responsive layouts, and lightweight CSS compositor animations that
// respect prefers-reduced-motion.
export function AiRobotIcon({
  size = 46,
  animated = true,
  state = 'idle',
  className = '',
}: AiRobotIconProps) {
  const uid = useId().replace(/:/g, '');
  const headGrad = `${uid}-head`;
  const bodyGrad = `${uid}-body`;
  const earGrad = `${uid}-ear`;
  const armGrad = `${uid}-arm`;
  const visorGrad = `${uid}-visor`;
  const eyeGrad = `${uid}-eye`;
  const tipGrad = `${uid}-tip`;
  const coreGrad = `${uid}-core`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`block shrink-0 tp-robot-state-${state} ${className}`}
      data-robot-state={state}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={headGrad} x1="32" y1="14" x2="32" y2="41" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#EFE8FD" />
          <stop offset="100%" stopColor="#CBB4F0" />
        </linearGradient>
        <linearGradient id={bodyGrad} x1="32" y1="40" x2="32" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FAF7FF" />
          <stop offset="72%" stopColor="#DFD0FA" />
          <stop offset="100%" stopColor="#B89CE8" />
        </linearGradient>
        <linearGradient id={earGrad} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#B592F2" />
          <stop offset="100%" stopColor="#6E3EC4" />
        </linearGradient>
        <linearGradient id={armGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F4EEFF" />
          <stop offset="100%" stopColor="#AE8DE8" />
        </linearGradient>
        <linearGradient id={visorGrad} x1="32" y1="19" x2="32" y2="37" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#170733" />
          <stop offset="100%" stopColor="#351668" />
        </linearGradient>
        <radialGradient id={eyeGrad} cx="50%" cy="42%" r="58%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="48%" stopColor="#D7C3FF" />
          <stop offset="100%" stopColor="#9A72F2" />
        </radialGradient>
        <radialGradient id={tipGrad} cx="35%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#FFF5D4" />
          <stop offset="55%" stopColor="#E6C6FF" />
          <stop offset="100%" stopColor="#9B6EF0" />
        </radialGradient>
        <radialGradient id={coreGrad} cx="45%" cy="40%" r="65%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="52%" stopColor="#E4C981" />
          <stop offset="100%" stopColor="#9B6EF0" />
        </radialGradient>
      </defs>

      {/* Soft Hover Shadow Beneath Floating Robot */}
      <ellipse
        cx="32"
        cy="59.2"
        rx="10.5"
        ry="2.2"
        fill="#130529"
        fillOpacity="0.48"
        className={animated ? 'tp-robot-shadow' : ''}
      />

      {/* Entire Floating Robot Character */}
      <g className={animated ? 'tp-robot-float' : ''}>
        {/* Neck Joint */}
        <rect x="28.5" y="38.2" width="7" height="4.2" rx="2" fill="#4A248A" />

        {/* Left Idle Arm */}
        <g className={animated ? 'tp-robot-arm-idle' : ''}>
          <rect
            x="13.2"
            y="42.4"
            width="5.6"
            height="10.2"
            rx="2.8"
            transform="rotate(14 16 44)"
            fill={`url(#${armGrad})`}
            stroke="#5D33A8"
            strokeWidth="0.9"
          />
          <circle cx="14" cy="52.2" r="2.2" fill="#8B5CE0" />
        </g>

        {/* Right Friendly Waving Arm */}
        <g className={animated ? 'tp-robot-arm-wave' : ''}>
          <rect
            x="45.2"
            y="38.8"
            width="5.6"
            height="10.2"
            rx="2.8"
            transform="rotate(36 48 45)"
            fill={`url(#${armGrad})`}
            stroke="#5D33A8"
            strokeWidth="0.9"
          />
          <circle cx="51" cy="39.8" r="2.2" fill="#E4C981" />
        </g>

        {/* Cute Rounded Robot Body / Torso */}
        <g className={animated ? 'tp-robot-body' : ''}>
          {/* Little Rounded Feet */}
          <ellipse cx="26.5" cy="54.8" rx="3.7" ry="2.2" fill="#7D4ED6" />
          <ellipse cx="37.5" cy="54.8" rx="3.7" ry="2.2" fill="#7D4ED6" />

          {/* Main Torso Shell */}
          <rect
            x="20.5"
            y="40.8"
            width="23"
            height="13.8"
            rx="6.9"
            fill={`url(#${bodyGrad})`}
            stroke="#5D33A8"
            strokeWidth="1"
          />

          {/* Soft Lavender Chest Panel */}
          <rect x="24.5" y="43.8" width="15" height="8" rx="4" fill="#EFE7FD" />

          {/* Glowing Chest Core */}
          <circle
            cx="32"
            cy="47.8"
            r="2.6"
            fill={`url(#${coreGrad})`}
            className={animated ? 'tp-robot-core' : ''}
          />
          <circle cx="31.3" cy="47.1" r="0.8" fill="#FFFFFF" />
        </g>

        {/* Head Group: Two Antennas + Ears + Glossy Head + Expressive Face */}
        <g className={animated ? 'tp-robot-head' : ''}>
          {/* Left Antenna */}
          <g className={animated ? 'tp-robot-ant-l' : ''}>
            <line
              x1="23.2"
              y1="16.2"
              x2="18.2"
              y2="8.8"
              stroke="#C9AEF6"
              strokeWidth="2.3"
              strokeLinecap="round"
            />
            <circle
              cx="17.6"
              cy="7.8"
              r="3"
              fill={`url(#${tipGrad})`}
              className={animated ? 'tp-robot-antenna' : ''}
            />
          </g>

          {/* Right Antenna */}
          <g className={animated ? 'tp-robot-ant-r' : ''}>
            <line
              x1="40.8"
              y1="16.2"
              x2="45.8"
              y2="8.8"
              stroke="#C9AEF6"
              strokeWidth="2.3"
              strokeLinecap="round"
            />
            <circle
              cx="46.4"
              cy="7.8"
              r="3"
              fill={`url(#${tipGrad})`}
              className={animated ? 'tp-robot-antenna' : ''}
            />
          </g>

          {/* Left & Right Ear Pods */}
          <rect
            x="9.2"
            y="23.4"
            width="5.6"
            height="11.2"
            rx="2.8"
            fill={`url(#${earGrad})`}
            stroke="#4D2492"
            strokeWidth="0.9"
          />
          <circle cx="11.4" cy="29" r="1.2" fill="#EFE6FF" fillOpacity="0.8" />
          <rect
            x="49.2"
            y="23.4"
            width="5.6"
            height="11.2"
            rx="2.8"
            fill={`url(#${earGrad})`}
            stroke="#4D2492"
            strokeWidth="0.9"
          />
          <circle cx="52.6" cy="29" r="1.2" fill="#EFE6FF" fillOpacity="0.8" />

          {/* Main Rounded Robot Head */}
          <rect
            x="13.5"
            y="14.6"
            width="37"
            height="25.8"
            rx="12.6"
            fill={`url(#${headGrad})`}
            stroke="#5D33A8"
            strokeWidth="1.1"
          />

          {/* Subtle Top Gloss Highlight on Head */}
          <path
            d="M22.5 17.8C26 16.5 34.5 16.4 39.5 17.8"
            stroke="#FFFFFF"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeOpacity="0.9"
          />

          {/* Dark Glossy Purple Visor Screen */}
          <rect
            x="18"
            y="19.6"
            width="28"
            height="16.2"
            rx="7.6"
            fill={`url(#${visorGrad})`}
          />

          {/* Subtle Visor Glass Reflection */}
          <ellipse
            cx="23.2"
            cy="22.4"
            rx="4.2"
            ry="1.2"
            transform="rotate(-14 23.2 22.4)"
            fill="#FFFFFF"
            fillOpacity="0.16"
          />

          {/* Expression 1: Friendly Open Blinking Eyes + Gentle Smile */}
          <g className={animated ? 'tp-robot-expr-normal' : ''}>
            <g className={animated ? 'tp-robot-eye-shift' : ''}>
              <g className={animated ? 'tp-robot-eyes' : ''}>
                <circle cx="26.3" cy="26.9" r="3.6" fill={`url(#${eyeGrad})`} />
                <circle cx="37.7" cy="26.9" r="3.6" fill={`url(#${eyeGrad})`} />
                <circle cx="27.4" cy="25.6" r="1.2" fill="#FFFFFF" />
                <circle cx="38.8" cy="25.6" r="1.2" fill="#FFFFFF" />
                <circle cx="25.2" cy="28.1" r="0.55" fill="#FFFFFF" fillOpacity="0.8" />
                <circle cx="36.6" cy="28.1" r="0.55" fill="#FFFFFF" fillOpacity="0.8" />
              </g>
            </g>

            {/* Small Friendly Mouth / Active Speech Bars */}
            {state === 'speaking' ? (
              <g className="tp-robot-speak-bars">
                <rect x="27" y="30.4" width="2" height="3.2" rx="1" fill="#F0DA98" />
                <rect x="31" y="29.4" width="2" height="5" rx="1" fill="#FFFFFF" />
                <rect x="35" y="30.4" width="2" height="3.2" rx="1" fill="#F0DA98" />
              </g>
            ) : state === 'error' ? (
              <path
                d="M28.5 33C30.2 31.3 33.8 31.3 35.5 33"
                stroke="#FDA4AF"
                strokeWidth="2"
                strokeLinecap="round"
              />
            ) : (
              <path
                d="M28.2 31.7C29.6 33.4 34.4 33.4 35.8 31.7"
                stroke="#EED394"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
            )}
          </g>

          {/* Expression 2: Occasional Joyful Smiling Eyes + Rosy Cheeks */}
          <g className={animated ? 'tp-robot-expr-happy' : 'opacity-0'}>
            <ellipse cx="22.3" cy="30.6" rx="2.3" ry="1.3" fill="#F098D0" fillOpacity="0.72" />
            <ellipse cx="41.7" cy="30.6" rx="2.3" ry="1.3" fill="#F098D0" fillOpacity="0.72" />
            <path
              d="M23.1 27.6C24.2 24.4 28.4 24.4 29.5 27.6"
              stroke="#E9DCFF"
              strokeWidth="2.3"
              strokeLinecap="round"
            />
            <path
              d="M34.5 27.6C35.6 24.4 39.8 24.4 40.9 27.6"
              stroke="#E9DCFF"
              strokeWidth="2.3"
              strokeLinecap="round"
            />
            <path
              d="M27.8 31.1C29.3 33.9 34.7 33.9 36.2 31.1"
              stroke="#F4DC9F"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          </g>
        </g>
      </g>
    </svg>
  );
}
