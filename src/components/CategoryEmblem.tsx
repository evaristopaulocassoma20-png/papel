import React from 'react';
import { motion } from 'motion/react';
import { CATEGORY_META, MissionCategory } from '../types/blochen';

interface CategoryEmblemProps {
  category: MissionCategory;
  size?: number;
  className?: string;
  interactive?: boolean;
}

export const CategoryEmblem: React.FC<CategoryEmblemProps> = ({
  category,
  size = 44,
  className = '',
  interactive = true,
}) => {
  const meta = CATEGORY_META[category];

  return (
    <motion.div
      whileHover={interactive ? { scale: 1.08, rotate: -2 } : undefined}
      transition={{ type: 'spring', stiffness: 420, damping: 24 }}
      className={`relative flex items-center justify-center rounded-xl shrink-0 overflow-hidden ${className}`}
      style={{
        width: size,
        height: size,
        backgroundColor: meta.surfaceTint,
        border: `1px solid ${meta.borderTint}`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.12), 0 6px 18px -6px ${meta.surfaceTint}`,
      }}
      title={`${meta.archetype} — ${meta.label}`}
    >
      <svg
        width={Math.round(size * 0.72)}
        height={Math.round(size * 0.72)}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {category === MissionCategory.BUG_BOUNTY && (
          <g>
            <path
              d="M11 38C12 31 15 26 24 26C33 26 36 31 37 38L32 41L24 39L16 41L11 38Z"
              fill="#151C24"
              stroke="#00FF88"
              strokeWidth="1.4"
            />
            <path
              d="M13 21C13 13 18 8 24 8C30 8 35 13 35 21L33 28H15L13 21Z"
              fill="#0B0F17"
              stroke="#00FF88"
              strokeWidth="1.6"
            />
            <ellipse cx="20" cy="20" rx="2.4" ry="4.2" fill="#00FF88" />
            <ellipse cx="28" cy="20" rx="2.4" ry="4.2" fill="#00FF88" />
            <path d="M18.6 19H21.4M18.6 21H21.4M26.6 19H29.4M26.6 21H29.4" stroke="#0B0F17" strokeWidth="0.9" />
            <path
              d="M38 11C42 15 43 22 40 28C41 22 39 17 34 14L38 11Z"
              fill="#00FF88"
            />
            <path d="M36 14L40 41" stroke="#64748B" strokeWidth="1.8" strokeLinecap="round" />
          </g>
        )}

        {category === MissionCategory.DESAFIOS_URBANOS && (
          <g>
            <path
              d="M14 19L11 7L19 14H29L37 7L34 19L36 27L24 31L12 27L14 19Z"
              fill="#FF3B5C"
              stroke="#FFFFFF"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
            <ellipse cx="24" cy="21" rx="7.5" ry="7" fill="#F8FAFC" />
            <ellipse cx="21" cy="21.5" rx="1.8" ry="2.6" fill="#0B0F17" />
            <ellipse cx="27" cy="21.5" rx="1.8" ry="2.6" fill="#0B0F17" />
            <path
              d="M15 30C18 33 30 33 33 30L36 40L24 37L12 40L15 30Z"
              fill="#C81E3D"
              stroke="#FFFFFF"
              strokeWidth="1.2"
            />
          </g>
        )}

        {category === MissionCategory.FISCALIZACAO_CIVICA && (
          <g>
            <path
              d="M17 15C13 13 11 9 13 5C14 9 17 11 20 12"
              stroke="#FFB800"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M31 15C35 13 37 9 35 5C34 9 31 11 28 12"
              stroke="#FFB800"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M16 18C16 13.5 19.5 11 24 11C28.5 11 32 13.5 32 18L30 27C28 29 20 29 18 27L16 18Z"
              fill="#F1E8D6"
              stroke="#FFB800"
              strokeWidth="1.4"
            />
            <circle cx="20.5" cy="20" r="2.2" fill="#FFB800" />
            <circle cx="27.5" cy="20" r="2.2" fill="#FFB800" />
            <path
              d="M16 29H32L35 40H13L16 29Z"
              fill="#1E2430"
              stroke="#FFB800"
              strokeWidth="1.4"
            />
            <path d="M19 29C22 32 26 32 29 29" stroke="#FFB800" strokeWidth="1.8" />
          </g>
        )}

        {category === MissionCategory.MARKETING_REDES && (
          <g>
            <path d="M15 17C12 12 13 7 16 5C16 9 18 11 20 13" fill="#00D1FF" />
            <path d="M33 17C36 12 35 7 32 5C32 9 30 11 28 13" fill="#00D1FF" />
            <path
              d="M15 20C15 14 19 10 24 10C29 10 33 14 33 20L31 28H17L15 20Z"
              fill="#0F263D"
              stroke="#00D1FF"
              strokeWidth="1.5"
            />
            <ellipse cx="24" cy="20.5" rx="6" ry="5.5" fill="#F1F5F9" />
            <ellipse cx="21.5" cy="20.5" rx="1.6" ry="2.4" fill="#0B0F17" />
            <ellipse cx="26.5" cy="20.5" rx="1.6" ry="2.4" fill="#0B0F17" />
            <path
              d="M14 29L24 32L34 29L37 40L29 38L24 41L19 38L11 40L14 29Z"
              fill="#0A3A5E"
              stroke="#00D1FF"
              strokeWidth="1.3"
            />
          </g>
        )}

        {category === MissionCategory.SERVICOS_GERAIS && (
          <g>
            <path
              d="M12 20L24 7L34 15L38 12L35 20H12Z"
              fill="#B84DFF"
              stroke="#F5D0FE"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
            <circle cx="24" cy="25" r="6" fill="#F8FAFC" stroke="#B84DFF" strokeWidth="1.2" />
            <circle cx="22" cy="24.5" r="1.5" fill="#0B0F17" />
            <circle cx="26" cy="24.5" r="1.5" fill="#0B0F17" />
            <path
              d="M15 31H33L36 41H12L15 31Z"
              fill="#2B1845"
              stroke="#B84DFF"
              strokeWidth="1.3"
            />
            <circle cx="10" cy="14" r="3" fill="#E879F9" />
            <path d="M10 17V41" stroke="#B84DFF" strokeWidth="1.8" strokeLinecap="round" />
          </g>
        )}
      </svg>
    </motion.div>
  );
};
