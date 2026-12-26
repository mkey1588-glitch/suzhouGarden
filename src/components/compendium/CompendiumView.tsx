import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Compass,
  Eye,
  Flower2,
  Grid2x2,
  Hammer,
  Landmark,
  Layers,
  MapPin,
  Mountain,
  Sparkles,
  Trees,
} from 'lucide-react';
import { getGardenByNameAsync } from '../../data';
import { COMPENDIUM_DATA } from '../../data/compendium';
import {
  useMuseumStore,
  type CompendiumSection,
} from '../../store/museumStore';
import type { ElementKind } from '../../types/blueprint';
import type {
  BotanySeasonLabel,
  CraftCategory,
  RockeryPrincipleCategory,
} from '../../types/compendium';
import { CitationQuote } from './CitationQuote';
import { LatticeSvgGallery } from './LatticeSvgGallery';
import { PavingSvgGallery } from './PavingSvgGallery';

interface SectionTab {
  id: CompendiumSection;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SECTION_TABS: SectionTab[] = [
  { id: 'architecture', label: '建筑形制大观', subtitle: '厅堂亭榭舫廊桥', icon: Landmark },
  { id: 'lattice', label: '苏式漏窗纹样', subtitle: '粉墙花窗漏景谱', icon: Grid2x2 },
  { id: 'paving', label: '花街铺地谱', subtitle: '碎瓦卵石地面画', icon: Layers },
  { id: 'rockery', label: '叠山理水理法', subtitle: '湖石黄石与名家', icon: Mountain },
  { id: 'botany', label: '四时花木谱', subtitle: '春夏秋冬古树志', icon: Flower2 },
  { id: 'scenery', label: '造景十八法', subtitle: '框漏借对障抑法', icon: Eye },
  { id: 'craft', label: '香山帮技艺', subtitle: '人类非遗营造脉', icon: Hammer },
];

const ROCKERY_CATEGORIES: Array<RockeryPrincipleCategory | '全部'> = [
  '全部',
  '选石品鉴',
  '叠山理法',
  '理水章法',
  '叠山名家',
];

const BOTANY_SEASONS: Array<{ id: BotanySeasonLabel | '全部'; label: string; color: string }> = [
  { id: '全部', label: '四时全览', color: '#181F26' },
  { id: '春', label: '春 · 芳华', color: '#4D6E59' },
  { id: '夏', label: '夏 · 荷风', color: '#3E7A74' },
  { id: '秋', label: '秋 · 枫桂', color: '#B86A35' },
  { id: '冬', label: '冬 · 岁寒', color: '#A9382C' },
  { id: '常青', label: '常青 · 松竹', color: '#355442' },
];

const CRAFT_CATEGORIES: Array<CraftCategory | '全部'> = [
  '全部',
  '木作',
  '瓦作',
  '石作',
  '砖雕',
  '油漆彩画',
  '叠山作',
  '非遗传承',
];

/** Bespoke architectural elevation silhouette SVG for each Suzhou building typology */
const ArchitectureSilhouetteSvg: React.FC<{
  elementKind?: ElementKind;
  name: string;
}> = ({ elementKind, name }) => {
  const key = elementKind ?? '';
  const ink = '#242E36';
  const tile = '#3B464E';
  const wood = '#7A4E38';
  const accent = '#A9382C';
  const water = '#6D9196';

  const renderForm = () => {
    if (key === 'pavilion_hex' || key === 'pavilion_square' || name.includes('亭') && !name.includes('半') && !name.includes('扇')) {
      return (
        <g>
          {/* Upturned hexagonal conical roof (攒尖顶) */}
          <path d="M120 22 L120 30" stroke={accent} strokeWidth="3" strokeLinecap="round" />
          <circle cx="120" cy="24" r="4" fill={accent} />
          <path d="M120 30 Q95 58 46 66 Q94 64 120 62 Q146 64 194 66 Q145 58 120 30 Z" fill={tile} />
          <path d="M46 66 Q120 60 194 66" stroke={ink} strokeWidth="2.5" fill="none" />
          {/* Columns & hanging lotus drops */}
          <line x1="74" y1="66" x2="74" y2="118" stroke={wood} strokeWidth="4" />
          <line x1="166" y1="66" x2="166" y2="118" stroke={wood} strokeWidth="4" />
          <line x1="102" y1="64" x2="102" y2="118" stroke={wood} strokeWidth="3" opacity="0.65" />
          <line x1="138" y1="64" x2="138" y2="118" stroke={wood} strokeWidth="3" opacity="0.65" />
          {/* Meirenkao railings (美人靠) */}
          <path d="M74 102 H166 M74 110 H166" stroke={wood} strokeWidth="2.2" />
          {/* Stone plinth */}
          <rect x="60" y="118" width="120" height="12" rx="1" fill="#8C9396" stroke={ink} strokeWidth="1.5" />
        </g>
      );
    }
    if (key === 'pavilion_fan' || key === 'pavilion_half' || name.includes('扇') || name.includes('半亭')) {
      return (
        <g>
          {/* Curved fan-shaped roof */}
          <path d="M42 66 Q120 30 198 66 L186 74 Q120 48 54 74 Z" fill={tile} />
          <path d="M54 74 Q120 54 186 74" stroke={ink} strokeWidth="2" fill="none" />
          <line x1="66" y1="72" x2="66" y2="118" stroke={wood} strokeWidth="4" />
          <line x1="120" y1="62" x2="120" y2="118" stroke={wood} strokeWidth="3.5" />
          <line x1="174" y1="72" x2="174" y2="118" stroke={wood} strokeWidth="4" />
          {/* Fan-shaped window outline in background wall */}
          <path d="M84 96 A44 44 0 0 1 156 96 L142 110 A24 24 0 0 0 98 110 Z" fill="#F6F2E9" stroke={ink} strokeWidth="1.8" />
          <rect x="52" y="118" width="136" height="11" fill="#8C9396" stroke={ink} strokeWidth="1.4" />
        </g>
      );
    }
    if (key === 'tower' || name.includes('楼') || name.includes('阁')) {
      return (
        <g>
          {/* Upper Xieshan roof */}
          <path d="M68 38 Q120 28 172 38 L190 54 Q120 48 50 54 Z" fill={tile} />
          {/* Upper floor */}
          <rect x="74" y="54" width="92" height="28" fill="#EFE9DC" stroke={wood} strokeWidth="2.5" />
          <line x1="98" y1="54" x2="98" y2="82" stroke={wood} strokeWidth="2" />
          <line x1="142" y1="54" x2="142" y2="82" stroke={wood} strokeWidth="2" />
          {/* Lower flying eaves */}
          <path d="M44 88 Q120 78 196 88 L184 82 H56 Z" fill={tile} />
          {/* Ground floor */}
          <rect x="64" y="88" width="112" height="32" fill="#F6F2E9" stroke={wood} strokeWidth="2.5" />
          <rect x="104" y="96" width="32" height="24" fill="none" stroke={accent} strokeWidth="1.8" />
          <rect x="52" y="120" width="136" height="10" fill="#8C9396" stroke={ink} strokeWidth="1.4" />
        </g>
      );
    }
    if (key === 'stone_boat' || name.includes('舫') || name.includes('船')) {
      return (
        <g>
          {/* Waterline */}
          <path d="M18 122 Q60 117 100 122 T180 122 T224 122" stroke={water} strokeWidth="2.5" fill="none" />
          {/* Stone boat hull */}
          <path d="M34 104 L52 122 H188 L208 102 Z" fill="#8D9699" stroke={ink} strokeWidth="1.8" />
          {/* Bow curved Juanpeng cabin */}
          <path d="M48 64 Q88 52 126 64 L134 72 H42 Z" fill={tile} />
          <rect x="54" y="72" width="72" height="32" fill="#F6F2E9" stroke={wood} strokeWidth="2.4" />
          <line x1="78" y1="72" x2="78" y2="104" stroke={wood} strokeWidth="1.8" />
          <line x1="102" y1="72" x2="102" y2="104" stroke={wood} strokeWidth="1.8" />
          {/* Two-story stern pavilion */}
          <path d="M132 42 Q162 34 192 42 L198 52 H126 Z" fill={tile} />
          <rect x="134" y="52" width="56" height="52" fill="#EFE9DC" stroke={wood} strokeWidth="2.4" />
          <line x1="134" y1="78" x2="190" y2="78" stroke={wood} strokeWidth="2" />
        </g>
      );
    }
    if (key === 'waterside_lounge' || name.includes('榭')) {
      return (
        <g>
          <path d="M22 124 Q80 119 140 124 T222 124" stroke={water} strokeWidth="2.8" fill="none" />
          <path d="M36 62 Q120 44 204 62 L194 70 H46 Z" fill={tile} />
          <rect x="54" y="70" width="132" height="36" fill="#FBF9F4" stroke={wood} strokeWidth="2.5" />
          <line x1="88" y1="70" x2="88" y2="106" stroke={wood} strokeWidth="2" />
          <line x1="152" y1="70" x2="152" y2="106" stroke={wood} strokeWidth="2" />
          <path d="M54 96 H186" stroke={accent} strokeWidth="2" />
          {/* Cantilevered platform over water */}
          <rect x="44" y="106" width="152" height="8" fill="#8C9396" stroke={ink} strokeWidth="1.4" />
          <line x1="68" y1="114" x2="68" y2="128" stroke="#6E787B" strokeWidth="4" />
          <line x1="120" y1="114" x2="120" y2="128" stroke="#6E787B" strokeWidth="4" />
          <line x1="172" y1="114" x2="172" y2="128" stroke="#6E787B" strokeWidth="4" />
        </g>
      );
    }
    if (key.startsWith('corridor') || name.includes('廊')) {
      return (
        <g>
          <path d="M24 62 Q120 50 216 62 L212 72 H28 Z" fill={tile} />
          {[42, 82, 120, 158, 198].map((x) => (
            <line key={x} x1={x} y1="72" x2={x} y2="118" stroke={wood} strokeWidth="3.5" />
          ))}
          {/* Back white wall with 3 rhythmic lattice windows */}
          <rect x="34" y="76" width="172" height="42" fill="#F4EFE4" opacity="0.88" />
          {[62, 120, 178].map((cx) => (
            <g key={cx}>
              <circle cx={cx} cy="96" r="11" fill="#DCE8E2" stroke={ink} strokeWidth="1.8" />
              <line x1={cx - 11} y1="96" x2={cx + 11} y2="96" stroke={ink} strokeWidth="1" />
              <line x1={cx} y1="85" x2={cx} y2="107" stroke={ink} strokeWidth="1" />
            </g>
          ))}
          <rect x="28" y="118" width="184" height="10" fill="#8C9396" stroke={ink} strokeWidth="1.3" />
        </g>
      );
    }
    if (key.startsWith('bridge') || name.includes('桥')) {
      return (
        <g>
          <path d="M18 118 Q120 113 222 118" stroke={water} strokeWidth="3" fill="none" />
          {/* Graceful stone arch bridge */}
          <path
            d="M32 116 Q120 44 208 116 L192 116 Q120 68 48 116 Z"
            fill="#9BA2A4"
            stroke={ink}
            strokeWidth="2"
          />
          {/* Stone railings */}
          <path d="M40 104 Q120 38 200 104" stroke={ink} strokeWidth="2.2" fill="none" />
          {[66, 94, 120, 146, 174].map((x, idx) => {
            const y = [86, 70, 64, 70, 86][idx];
            return <line key={x} x1={x} y1={y} x2={x} y2={y + 16} stroke={ink} strokeWidth="2" />;
          })}
        </g>
      );
    }
    if (key.startsWith('gate') || key.startsWith('wall') || name.includes('墙') || name.includes('门')) {
      return (
        <g>
          {/* Undulating cloud-dragon tile wall (云墙) */}
          <path d="M24 58 Q72 44 120 56 T216 54 L216 124 H24 Z" fill="#F4EFE4" stroke={ink} strokeWidth="1.5" />
          <path d="M20 58 Q72 44 120 56 T220 54" stroke={tile} strokeWidth="8" fill="none" strokeLinecap="round" />
          {/* Moon gate aperture */}
          <circle cx="120" cy="94" r="30" fill="#DCEAE3" stroke={tile} strokeWidth="4" />
          <path d="M108 110 Q120 82 134 110" stroke="#4D6E59" strokeWidth="3" fill="none" />
          {/* Side lattice windows */}
          <rect x="44" y="76" width="26" height="26" fill="#E6EFEA" stroke={tile} strokeWidth="2.5" />
          <rect x="170" y="76" width="26" height="26" fill="#E6EFEA" stroke={tile} strokeWidth="2.5" />
        </g>
      );
    }
    if (key === 'hall_mandarin' || name.includes('鸳鸯')) {
      return (
        <g>
          {/* Twin Mandarin-Duck Hall roof silhouette (前后卷棚双脊) */}
          <path d="M36 62 Q82 40 120 56 Q158 40 204 62 L194 72 H46 Z" fill={tile} />
          <rect x="52" y="72" width="136" height="46" fill="#FBF9F4" stroke={wood} strokeWidth="2.5" />
          {/* Central screen divider */}
          <line x1="120" y1="72" x2="120" y2="118" stroke={accent} strokeWidth="3.5" strokeDasharray="4 3" />
          <line x1="84" y1="72" x2="84" y2="118" stroke={wood} strokeWidth="2" />
          <line x1="156" y1="72" x2="156" y2="118" stroke={wood} strokeWidth="2" />
          <rect x="42" y="118" width="156" height="11" fill="#8C9396" stroke={ink} strokeWidth="1.4" />
        </g>
      );
    }
    // Default Main Hall / Study (歇山顶大厅)
    return (
      <g>
        <path d="M52 46 H188 L210 70 Q120 62 30 70 Z" fill={tile} />
        <line x1="56" y1="45" x2="184" y2="45" stroke={ink} strokeWidth="3.5" />
        {/* Plaque under eaves */}
        <rect x="102" y="70" width="36" height="12" fill={ink} stroke="#B88B4A" strokeWidth="1.2" />
        {/* Columns and long lattice doors */}
        <rect x="48" y="70" width="144" height="48" fill="#FBF9F4" stroke={wood} strokeWidth="2.5" />
        {[72, 96, 144, 168].map((x) => (
          <line key={x} x1={x} y1="70" x2={x} y2="118" stroke={wood} strokeWidth="2.4" />
        ))}
        <rect x="38" y="118" width="164" height="11" fill="#8C9396" stroke={ink} strokeWidth="1.5" />
      </g>
    );
  };

  return (
    <svg viewBox="0 0 240 144" className="h-full w-full select-none">
      <rect width="240" height="144" fill="#F6F2E9" />
      {/* Subtle architectural elevation grid */}
      <line x1="16" y1="129" x2="224" y2="129" stroke="rgba(46,58,66,0.22)" strokeWidth="1" strokeDasharray="3 3" />
      {renderForm()}
    </svg>
  );
};

/** Schematic Sightline Diagram SVG for 《园冶》 Scenery Techniques */
const SceneryDiagramSvg: React.FC<{ diagramKey: string; name: string }> = ({
  diagramKey,
  name,
}) => {
  const key = (diagramKey || '').toLowerCase();
  const eyeColor = '#A9382C';
  const rayColor = '#B88B4A';
  const wallColor = '#343D44';
  const focusColor = '#4D6E59';

  return (
    <svg
      viewBox="0 0 260 120"
      className="h-full w-full select-none"
      role="img"
      aria-label={`造景示意图：${name}`}
    >
      <rect width="260" height="120" fill="#F4EFE4" rx="8" />
      {/* Viewer eye marker on left */}
      <g transform="translate(26, 60)">
        <circle cx="0" cy="0" r="7" fill={eyeColor} opacity="0.16" />
        <circle cx="0" cy="0" r="3.5" fill={eyeColor} />
        <text x="0" y="20" textAnchor="middle" fontSize="9" fill="#6E787B">
          观者
        </text>
      </g>

      {/* Technique-specific architectural geometry */}
      {key === 'framing' || key === 'enframing' ? (
        <g>
          <polygon points="32,60 126,34 126,86" fill={rayColor} opacity="0.14" />
          <polygon points="126,34 218,22 218,98 126,86" fill={rayColor} opacity="0.08" />
          <line x1="32" y1="60" x2="216" y2="34" stroke={rayColor} strokeWidth="1.4" strokeDasharray="4 3" />
          <line x1="32" y1="60" x2="216" y2="86" stroke={rayColor} strokeWidth="1.4" strokeDasharray="4 3" />
          {/* Moon gate or twin framing walls */}
          <rect x="122" y="14" width="7" height="22" fill={wallColor} />
          <rect x="122" y="84" width="7" height="22" fill={wallColor} />
          <circle cx="125.5" cy="60" r="24" fill="none" stroke={wallColor} strokeWidth="2.4" />
          <text x="125" y="113" textAnchor="middle" fontSize="8.5" fill="#2E3A42">
            {key === 'enframing' ? '夹景双屏' : '月洞框景'}
          </text>
          {/* Focal scenery */}
          <path d="M206 78 L218 44 L230 78 Z" fill={focusColor} opacity="0.85" />
          <circle cx="218" cy="40" r="4" fill={eyeColor} />
        </g>
      ) : key === 'leaking' || key === 'penetrating' ? (
        <g>
          <line x1="32" y1="60" x2="218" y2="42" stroke={rayColor} strokeWidth="1.2" strokeDasharray="3 3" />
          <line x1="32" y1="60" x2="218" y2="60" stroke={rayColor} strokeWidth="1.4" strokeDasharray="3 3" />
          <line x1="32" y1="60" x2="218" y2="78" stroke={rayColor} strokeWidth="1.2" strokeDasharray="3 3" />
          {/* Perforated lattice wall */}
          <rect x="118" y="16" width="8" height="88" fill={wallColor} />
          {[36, 52, 68, 84].map((y) => (
            <rect key={y} x="117" y={y} width="10" height="8" fill="#DCEAE4" stroke={wallColor} strokeWidth="1" />
          ))}
          <text x="122" y="113" textAnchor="middle" fontSize="8.5" fill="#2E3A42">
            粉墙花窗漏透
          </text>
          <path d="M196 86 Q206 46 202 28 M214 86 Q220 50 222 32" stroke={focusColor} strokeWidth="3.5" fill="none" />
          <circle cx="216" cy="54" r="9" fill={focusColor} opacity="0.3" />
        </g>
      ) : key === 'borrowing' ? (
        <g>
          <line x1="32" y1="68" x2="226" y2="28" stroke={rayColor} strokeWidth="1.6" strokeDasharray="4 3" />
          {/* Low garden boundary wall */}
          <rect x="118" y="64" width="8" height="40" fill={wallColor} />
          <text x="122" y="114" textAnchor="middle" fontSize="8.5" fill="#2E3A42">
            矮墙借远景
          </text>
          {/* Distant pagoda outside garden (like 北寺塔) */}
          <path d="M214 82 L222 24 L230 82 Z" fill="#5C7F84" opacity="0.82" />
          <line x1="210" y1="44" x2="234" y2="44" stroke="#343D44" strokeWidth="2" />
          <line x1="212" y1="58" x2="232" y2="58" stroke="#343D44" strokeWidth="2" />
          <path d="M180 86 Q216 54 248 86 Z" fill={focusColor} opacity="0.28" />
          <text x="222" y="98" textAnchor="middle" fontSize="8.5" fill="#375542">
            园外远塔山影
          </text>
        </g>
      ) : key === 'screening' || key === 'suppressing' ? (
        <g>
          {/* Curved path bending around rockery/screen */}
          <path
            d="M34 60 Q76 60 98 34 T166 56 T222 58"
            fill="none"
            stroke={rayColor}
            strokeWidth="2.2"
            strokeDasharray="4 3"
          />
          {/* Taihu rockery screen right after entry */}
          <path
            d="M84 88 Q92 42 110 52 Q122 36 130 66 Q136 84 124 90 Z"
            fill="#6E787B"
            stroke={wallColor}
            strokeWidth="1.5"
          />
          <text x="108" y="106" textAnchor="middle" fontSize="8.5" fill="#2E3A42">
            山石障抑·欲扬先抑
          </text>
          {/* Open expansive inner vista */}
          <ellipse cx="206" cy="60" rx="34" ry="26" fill={focusColor} opacity="0.22" stroke={focusColor} strokeWidth="1.5" />
          <text x="206" y="63" textAnchor="middle" fontSize="9" fill="#375542">
            豁然开朗
          </text>
        </g>
      ) : key === 'reflection' ? (
        <g>
          {/* Pond mirror plane */}
          <rect x="64" y="62" width="166" height="36" rx="6" fill="#5C7F84" opacity="0.24" />
          <line x1="64" y1="62" x2="230" y2="62" stroke="#5C7F84" strokeWidth="1.8" />
          {/* Pavilion above water */}
          <path d="M168 38 L194 24 L220 38 Z" fill={wallColor} />
          <rect x="176" y="38" width="36" height="22" fill="#FBF9F4" stroke={wallColor} strokeWidth="1.6" />
          {/* Inverted reflection in water */}
          <g opacity="0.42" transform="translate(0, 124) scale(1, -1)">
            <path d="M168 38 L194 24 L220 38 Z" fill={wallColor} />
            <rect x="176" y="38" width="36" height="22" fill="#FBF9F4" stroke={wallColor} strokeWidth="1.6" />
          </g>
          <path d="M32 58 L142 62 L194 34" fill="none" stroke={rayColor} strokeWidth="1.5" strokeDasharray="4 3" />
          <text x="148" y="112" textAnchor="middle" fontSize="8.5" fill="#375542">
            静水倒影 · 虚实相生
          </text>
        </g>
      ) : key === 'winding' ? (
        <g>
          <path
            d="M34 84 C68 84 62 34 102 36 C140 38 130 88 172 82 C202 78 212 48 232 42"
            fill="none"
            stroke={rayColor}
            strokeWidth="3"
            strokeDasharray="5 3"
          />
          <circle cx="88" cy="64" r="14" fill={focusColor} opacity="0.28" />
          <circle cx="156" cy="48" r="16" fill="#6E787B" opacity="0.35" />
          <rect x="218" y="28" width="24" height="24" rx="3" fill={focusColor} opacity="0.82" />
          <text x="136" y="109" textAnchor="middle" fontSize="8.5" fill="#2E3A42">
            曲径通幽 · 步移景异
          </text>
        </g>
      ) : key === 'adding' ? (
        <g>
          <line x1="34" y1="60" x2="216" y2="54" stroke={rayColor} strokeWidth="1.5" strokeDasharray="4 3" />
          {/* Foreground swaying bamboo/plum branch */}
          <path d="M88 96 Q102 52 122 24" stroke={focusColor} strokeWidth="3.2" fill="none" />
          <circle cx="108" cy="44" r="5" fill={eyeColor} opacity="0.85" />
          <circle cx="118" cy="30" r="4" fill={eyeColor} opacity="0.8" />
          {/* Midground pavilion */}
          <path d="M182 44 L208 28 L234 44 Z" fill={wallColor} />
          <rect x="190" y="44" width="36" height="32" fill="#FBF9F4" stroke={wallColor} strokeWidth="1.6" />
          <text x="136" y="110" textAnchor="middle" fontSize="8.5" fill="#2E3A42">
            前景花枝添景 · 层次顿生
          </text>
        </g>
      ) : key === 'dividing' ? (
        <g>
          {/* Central dividing double-corridor / wall */}
          <rect x="128" y="22" width="12" height="72" rx="2" fill={wallColor} />
          <rect x="128" y="48" width="12" height="18" fill="#DCEAE4" stroke={wallColor} strokeWidth="1" />
          {/* Two contrasting courtyards */}
          <ellipse cx="82" cy="58" rx="32" ry="24" fill="#5C7F84" opacity="0.24" />
          <ellipse cx="192" cy="58" rx="36" ry="26" fill={focusColor} opacity="0.22" />
          <line x1="34" y1="58" x2="218" y2="58" stroke={rayColor} strokeWidth="1.5" strokeDasharray="4 3" />
          <text x="134" y="110" textAnchor="middle" fontSize="8.5" fill="#2E3A42">
            廊墙分景 · 隔而不断
          </text>
        </g>
      ) : (
        /* opposite */
        <g>
          <line x1="34" y1="60" x2="216" y2="60" stroke={rayColor} strokeWidth="1.8" strokeDasharray="4 3" />
          <path d="M34 60 Q94 32 132 60 T216 60" fill="none" stroke={focusColor} strokeWidth="1.5" opacity="0.55" />
          {/* Left Pavilion */}
          <rect x="56" y="46" width="24" height="28" rx="3" fill="#FBF9F4" stroke={wallColor} strokeWidth="1.8" />
          {/* Water pool divider in middle */}
          <ellipse cx="136" cy="60" rx="34" ry="22" fill="#5C7F84" opacity="0.22" stroke="#5C7F84" strokeWidth="1.4" />
          {/* Opposite Pavilion */}
          <rect x="198" y="44" width="28" height="32" rx="3" fill={focusColor} opacity="0.82" />
          <text x="136" y="106" textAnchor="middle" fontSize="8.5" fill="#2E3A42">
            隔水对景 · 互为画眼
          </text>
        </g>
      )}
    </svg>
  );
};

export const CompendiumView: React.FC = () => {
  const {
    allGardens,
    catalogLoaded,
    catalogError,
    ensureCatalogLoaded,
    compendiumSection,
    setCompendiumSection,
    openGardenInImmerse,
    openGardenMonograph,
  } = useMuseumStore();

  useEffect(() => {
    void ensureCatalogLoaded().catch(() => {});
  }, [ensureCatalogLoaded]);

  const [rockeryCat, setRockeryCat] = useState<RockeryPrincipleCategory | '全部'>('全部');
  const [botanySeason, setBotanySeason] = useState<BotanySeasonLabel | '全部'>('全部');
  const [craftCat, setCraftCat] = useState<CraftCategory | '全部'>('全部');
  const [jumpError, setJumpError] = useState<string | null>(null);

  const findGardenByName = useMemo(() => {
    return (gardenName: string) => {
      const clean = gardenName.trim();
      return (
        allGardens.find((g) => g.name === clean) ??
        allGardens.find((g) => g.alias && g.alias.includes(clean)) ??
        allGardens.find((g) => clean.includes(g.name) || g.name.includes(clean))
      );
    };
  }, [allGardens]);

  const handleJumpGarden = async (gardenName: string, enableDeconstruct = false) => {
    setJumpError(null);
    try {
      const match =
        findGardenByName(gardenName) ?? (await getGardenByNameAsync(gardenName));
      if (match) {
        openGardenInImmerse(match.id, enableDeconstruct);
      } else {
        setJumpError(`暂未在名录中检索到「${gardenName}」的三维档案`);
      }
    } catch (err) {
      setJumpError(
        err instanceof Error && err.message
          ? `跳转「${gardenName}」失败：${err.message}`
          : `加载「${gardenName}」档案失败，请重试`,
      );
    }
  };

  const handleOpenGardenDossier = async (gardenName: string) => {
    setJumpError(null);
    try {
      const match =
        findGardenByName(gardenName) ?? (await getGardenByNameAsync(gardenName));
      if (match) {
        openGardenMonograph(match.id, 'architecture');
      } else {
        setJumpError(`暂未在名录中检索到「${gardenName}」的图志档案`);
      }
    } catch (err) {
      setJumpError(
        err instanceof Error && err.message
          ? `调阅「${gardenName}」图志失败：${err.message}`
          : `加载「${gardenName}」图志失败，请重试`,
      );
    }
  };

  const filteredRockery = useMemo(() => {
    if (rockeryCat === '全部') return COMPENDIUM_DATA.rockeryPrinciples;
    return COMPENDIUM_DATA.rockeryPrinciples.filter((r) => r.category === rockeryCat);
  }, [rockeryCat]);

  const filteredBotany = useMemo(() => {
    if (botanySeason === '全部') return COMPENDIUM_DATA.seasonalBotany;
    return COMPENDIUM_DATA.seasonalBotany.filter((b) => b.season === botanySeason);
  }, [botanySeason]);

  const filteredCraft = useMemo(() => {
    if (craftCat === '全部') return COMPENDIUM_DATA.craftTraditions;
    return COMPENDIUM_DATA.craftTraditions.filter((c) => c.category === craftCat);
  }, [craftCat]);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
      {/* Compendium Classical Header Banner */}
      <section className="xuan-card lattice-frame relative overflow-hidden rounded-2xl p-6 sm:p-9">
        <div className="pointer-events-none absolute -right-10 -top-10 h-52 w-52 rounded-full bg-[#B88B4A]/8 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-12 left-1/3 h-44 w-44 rounded-full bg-[#4D6E59]/8 blur-2xl" />

        <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-3xl space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="seal-stamp px-2.5 py-1 text-xs">园冶典藏</span>
              <span className="text-xs tracking-[0.22em] text-[#6E787B]">
                明 · 计成《园冶》 · 文震亨《长物志》 · 香山帮营造法式
              </span>
            </div>
            <h2 className="font-serif-sc text-2xl font-bold tracking-wide text-[#181F26] sm:text-4xl">
              {COMPENDIUM_DATA.title}
            </h2>
            <p className="font-serif-sc text-sm tracking-[0.14em] text-[#A9382C] sm:text-base">
              {COMPENDIUM_DATA.subtitle}
            </p>
            <p className="text-sm leading-7 text-[#2E3A42]/85">
              {COMPENDIUM_DATA.preface}
            </p>
          </div>

          {/* Museum Compendium Counters */}
          <div className="grid shrink-0 grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-2">
            {[
              { n: COMPENDIUM_DATA.architectureTypologies.length, label: '经典形制' },
              { n: COMPENDIUM_DATA.latticeMotifs.length, label: '漏窗纹样' },
              { n: COMPENDIUM_DATA.sceneryTechniques.length, label: '造景理法' },
              { n: COMPENDIUM_DATA.seasonalBotany.length, label: '四时花木' },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-[#2E3A42]/12 bg-[#F6F2E9]/85 px-4 py-2.5 text-center"
              >
                <div className="font-serif-sc text-xl font-bold text-[#181F26]">
                  {item.n}
                </div>
                <div className="text-[11px] text-[#6E787B]">{item.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Non-blocking Catalog / Jump Error Banner */}
      {(jumpError || (!catalogLoaded && catalogError)) && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#A9382C]/35 bg-[#A9382C]/8 px-4 py-2.5 text-xs text-[#A9382C]">
          <span>
            {jumpError ?? `完整名录同步受阻：${catalogError}`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setJumpError(null);
                void ensureCatalogLoaded().catch(() => {});
              }}
              className="inline-flex min-h-6 items-center justify-center rounded-lg bg-[#A9382C] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#8A2A20]"
            >
              重新加载
            </button>
            {jumpError && (
              <button
                type="button"
                onClick={() => setJumpError(null)}
                className="inline-flex min-h-6 items-center justify-center rounded-lg border border-[#A9382C]/30 px-2.5 py-1 text-[11px] text-[#A9382C] hover:bg-[#A9382C]/10"
              >
                关闭
              </button>
            )}
          </div>
        </div>
      )}

      {/* Section Navigation Tabs */}
      <nav
        aria-label="园冶图谱章节"
        className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7"
      >
        {SECTION_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = compendiumSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCompendiumSection(tab.id)}
              className={`group flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                isActive
                  ? 'border-[#181F26] bg-[#181F26] text-[#F6F2E9] shadow-md'
                  : 'border-[#2E3A42]/14 bg-[#FBF9F4] text-[#181F26] hover:border-[#A9382C]/45 hover:bg-[#F6F2E9]'
              }`}
            >
              <Icon
                className={`h-4 w-4 ${
                  isActive
                    ? 'text-[#E5B977]'
                    : 'text-[#6E787B] group-hover:text-[#A9382C]'
                }`}
              />
              <span className="mt-2 font-serif-sc text-sm font-semibold">
                {tab.label}
              </span>
              <span
                className={`mt-0.5 text-[11px] ${
                  isActive ? 'text-[#F6F2E9]/70' : 'text-[#6E787B]'
                }`}
              >
                {tab.subtitle}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Active Section Content */}
      <div className="mt-7 animate-ink-in">
        {/* 1. 建筑形制大观 */}
        {compendiumSection === 'architecture' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {COMPENDIUM_DATA.architectureTypologies.map((typ) => (
              <article
                key={typ.id}
                className="xuan-card flex flex-col overflow-hidden rounded-2xl"
              >
                <div className="grid grid-cols-1 border-b border-[#2E3A42]/10 sm:grid-cols-12">
                  <div className="border-b border-[#2E3A42]/10 bg-[#F6F2E9] sm:col-span-5 sm:border-b-0 sm:border-r">
                    <ArchitectureSilhouetteSvg
                      elementKind={typ.elementKind}
                      name={typ.name}
                    />
                  </div>
                  <div className="flex flex-col justify-between p-4 sm:col-span-7">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-serif-sc text-xl font-bold text-[#181F26]">
                          {typ.name}
                        </h3>
                        <span className="text-[11px] uppercase tracking-widest text-[#6E787B]">
                          {typ.pinyin}
                        </span>
                      </div>
                      <CitationQuote
                        itemId={typ.id}
                        raw={typ.classicalQuote}
                        className="mt-2"
                        fallbackClassName="border-l-2 border-[#A9382C] pl-2.5 font-serif-sc text-xs italic leading-5 text-[#7A342B]"
                      />
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {typ.roofForms.map((rf) => (
                        <span
                          key={rf}
                          className="rounded border border-[#B88B4A]/35 bg-[#B88B4A]/10 px-2 py-0.5 text-[11px] text-[#7A5722]"
                        >
                          {rf}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between space-y-4 p-5">
                  <div className="space-y-3">
                    <p className="text-sm leading-6 text-[#2E3A42]/90">
                      {typ.description}
                    </p>
                    <div className="rounded-xl bg-[#F6F2E9]/80 p-3">
                      <div className="text-[11px] font-medium text-[#6E787B]">
                        空间职司 · 结构构造特征
                      </div>
                      <div className="mt-1 text-xs font-medium text-[#181F26]">
                        {typ.spatialRole}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {typ.structuralFeatures.map((feat) => (
                          <span
                            key={feat}
                            className="rounded-md border border-[#2E3A42]/12 bg-[#FBF9F4] px-2 py-0.5 text-[11px] text-[#2E3A42]"
                          >
                            {feat}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Representative Suzhou Examples */}
                  <div className="space-y-2 border-t border-[#2E3A42]/10 pt-3">
                    <div className="text-[11px] font-medium text-[#6E787B]">
                      苏园名构实证
                    </div>
                    <div className="space-y-1.5">
                      {typ.representativeExamples.map((ex, i) => {
                        const matched = findGardenByName(ex.gardenName);
                        return (
                          <div
                            key={`${ex.gardenName}-${i}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F6F2E9]/60 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="font-serif-sc font-semibold text-[#181F26]">
                                {ex.gardenName} · {ex.structureName}
                              </span>
                              <span className="ml-2 text-[#6E787B]">
                                {ex.note}
                              </span>
                            </div>
                            {(matched || !catalogLoaded) && (
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleJumpGarden(ex.gardenName, false)}
                                  className="inline-flex min-h-6 items-center justify-center rounded border border-[#4D6E59]/35 bg-[#4D6E59]/10 px-2 py-0.5 text-[11px] font-medium text-[#345441] hover:bg-[#4D6E59] hover:text-white"
                                >
                                  3D实景
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleJumpGarden(ex.gardenName, true)}
                                  className="inline-flex min-h-6 items-center justify-center rounded border border-[#A9382C]/35 bg-[#A9382C]/10 px-2 py-0.5 text-[11px] font-medium text-[#A9382C] hover:bg-[#A9382C] hover:text-white"
                                >
                                  拆解
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* 2. 苏式漏窗纹样库 */}
        {compendiumSection === 'lattice' && (
          <LatticeSvgGallery
            motifs={COMPENDIUM_DATA.latticeMotifs}
            onSelectGardenName={(name) => handleJumpGarden(name, false)}
          />
        )}

        {/* 3. 花街铺地谱 */}
        {compendiumSection === 'paving' && (
          <PavingSvgGallery
            patterns={COMPENDIUM_DATA.pavingPatterns}
            onSelectGardenName={(name) => handleJumpGarden(name, false)}
          />
        )}

        {/* 4. 叠山理水理法 */}
        {compendiumSection === 'rockery' && (
          <div className="space-y-6">
            {/* Taihu Stone vs Yellow Stone Comparative Banner */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="xuan-card rounded-2xl p-5">
                <div className="flex items-center gap-2.5">
                  <span className="seal-stamp px-2 py-1 text-xs">太湖石</span>
                  <h3 className="font-serif-sc text-lg font-bold text-[#181F26]">
                    瘦 · 皱 · 漏 · 透 — 灵动奇巧
                  </h3>
                </div>
                <p className="mt-2.5 text-xs leading-6 text-[#2E3A42]/85">
                  产于太湖洞庭西山及周边石灰岩溶蚀带，经千载水浪冲刷而成涡洞贯通、玲珑剔透之姿。独峰置庭如留园「冠云峰」、织造署「瑞云峰」；群峰叠壑如狮子林湖石迷宫。
                </p>
              </div>
              <div className="xuan-card rounded-2xl p-5">
                <div className="flex items-center gap-2.5">
                  <span className="seal-stamp-outline px-2 py-1 text-xs">黄石叠山</span>
                  <h3 className="font-serif-sc text-lg font-bold text-[#181F26]">
                    棱角分明 · 浑厚峭拔 — 宋画斧劈
                  </h3>
                </div>
                <p className="mt-2.5 text-xs leading-6 text-[#2E3A42]/85">
                  多采自尧峰山、虞山石英砂岩，石质坚硬、节理方整，长于模拟荆浩、范宽北派山水之峻拔气势。以耦园「黄石假山」、网师园「云岗」、艺圃池北石壁、常熟燕园最为称绝。
                </p>
              </div>
            </div>

            {/* Category Filter */}
            <div className="flex flex-wrap gap-1.5">
              {ROCKERY_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setRockeryCat(cat)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    rockeryCat === cat
                      ? 'bg-[#181F26] text-[#F6F2E9]'
                      : 'border border-[#2E3A42]/14 bg-[#FBF9F4] text-[#2E3A42] hover:bg-[#EFE9DC]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredRockery.map((item) => (
                <article
                  key={item.id}
                  className="xuan-card flex flex-col justify-between rounded-2xl p-5"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded bg-[#5C7F84]/12 px-2.5 py-0.5 text-xs font-medium text-[#37595E]">
                        {item.category}
                      </span>
                      <span className="text-xs text-[#6E787B]">
                        {item.stoneOrWaterType}
                      </span>
                    </div>
                    <h3 className="font-serif-sc text-xl font-bold text-[#181F26]">
                      {item.title}
                    </h3>
                    {item.classicalQuote && (
                      <CitationQuote
                        itemId={item.id}
                        raw={item.classicalQuote}
                        fallbackClassName="border-l-2 border-[#B88B4A] pl-3 font-serif-sc text-xs italic leading-6 text-[#7A5722]"
                      />
                    )}
                    <p className="text-sm leading-7 text-[#2E3A42]/90">
                      {item.description}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {item.keywords.map((kw) => (
                        <span
                          key={kw}
                          className="rounded-full border border-[#2E3A42]/12 bg-[#F6F2E9] px-2.5 py-0.5 text-[11px] text-[#2E3A42]"
                        >
                          {kw}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4 space-y-2 border-t border-[#2E3A42]/10 pt-3">
                    <div className="text-xs text-[#6E787B]">
                      <span className="font-medium text-[#181F26]">宗师/典案：</span>
                      {item.masterOrCase}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {item.representativeGardens.map((gName) => (
                        <button
                          key={gName}
                          type="button"
                          onClick={() => handleJumpGarden(gName, true)}
                          className="inline-flex min-h-6 items-center gap-1 rounded-md border border-[#2E3A42]/15 bg-[#FBF9F4] px-2.5 py-1 text-[11px] font-medium text-[#181F26] hover:border-[#A9382C] hover:text-[#A9382C]"
                        >
                          <MapPin className="h-3 w-3 text-[#A9382C]" />
                          {gName}
                        </button>
                      ))}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        {/* 5. 四时花木谱 */}
        {compendiumSection === 'botany' && (
          <div className="space-y-6">
            {/* Interactive Four-Season Botanical Wheel Header */}
            <div className="xuan-card lattice-frame rounded-2xl p-5 sm:p-6">
              <div className="flex flex-col items-center gap-6 md:flex-row">
                {/* Custom SVG Four-Season Dial */}
                <div className="w-44 shrink-0">
                  <svg viewBox="0 0 180 180" className="h-full w-full">
                    <circle cx="90" cy="90" r="82" fill="#F6F2E9" stroke="rgba(46,58,66,0.16)" strokeWidth="1.5" />
                    {/* 4 Seasonal Quadrants */}
                    <path
                      d="M90 90 L90 12 A78 78 0 0 1 168 90 Z"
                      fill="#4D6E59"
                      opacity={botanySeason === '春' || botanySeason === '全部' ? 0.85 : 0.22}
                      className="cursor-pointer transition-opacity"
                      onClick={() => setBotanySeason('春')}
                    />
                    <path
                      d="M90 90 L168 90 A78 78 0 0 1 90 168 Z"
                      fill="#3E7A74"
                      opacity={botanySeason === '夏' || botanySeason === '全部' ? 0.85 : 0.22}
                      className="cursor-pointer transition-opacity"
                      onClick={() => setBotanySeason('夏')}
                    />
                    <path
                      d="M90 90 L90 168 A78 78 0 0 1 12 90 Z"
                      fill="#B86A35"
                      opacity={botanySeason === '秋' || botanySeason === '全部' ? 0.85 : 0.22}
                      className="cursor-pointer transition-opacity"
                      onClick={() => setBotanySeason('秋')}
                    />
                    <path
                      d="M90 90 L12 90 A78 78 0 0 1 90 12 Z"
                      fill="#A9382C"
                      opacity={botanySeason === '冬' || botanySeason === '全部' ? 0.85 : 0.22}
                      className="cursor-pointer transition-opacity"
                      onClick={() => setBotanySeason('冬')}
                    />
                    <circle
                      cx="90"
                      cy="90"
                      r="34"
                      fill="#FBF9F4"
                      stroke="#B88B4A"
                      strokeWidth="2"
                      className="cursor-pointer"
                      onClick={() => setBotanySeason('全部')}
                    />
                    <text x="90" y="86" textAnchor="middle" fontSize="13" fontWeight="700" fill="#181F26">
                      四时
                    </text>
                    <text x="90" y="102" textAnchor="middle" fontSize="10" fill="#6E787B">
                      花木轮
                    </text>
                    <text x="128" y="56" textAnchor="middle" fontSize="14" fontWeight="700" fill="#F6F2E9" className="pointer-events-none">春</text>
                    <text x="128" y="132" textAnchor="middle" fontSize="14" fontWeight="700" fill="#F6F2E9" className="pointer-events-none">夏</text>
                    <text x="52" y="132" textAnchor="middle" fontSize="14" fontWeight="700" fill="#F6F2E9" className="pointer-events-none">秋</text>
                    <text x="52" y="56" textAnchor="middle" fontSize="14" fontWeight="700" fill="#F6F2E9" className="pointer-events-none">冬</text>
                  </svg>
                </div>

                <div className="flex-1 space-y-3">
                  <div className="flex items-center gap-2">
                    <Trees className="h-4 w-4 text-[#4D6E59]" />
                    <h3 className="font-serif-sc text-xl font-bold text-[#181F26]">
                      苏园植物配置：春花、夏荷、秋叶、冬枝，兼配常青松竹
                    </h3>
                  </div>
                  <p className="text-sm leading-7 text-[#2E3A42]/85">
                    苏州园林植物配置忌成行列植，贵在三五成丛、依石伴水，与粉墙黛瓦形成天然水墨画影；更重诗意寄托——「松竹梅」岁寒三友、「玉堂富贵」玉兰海棠牡丹桂花、「留得残荷听雨声」四时声景俱备。
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {BOTANY_SEASONS.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setBotanySeason(s.id)}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-all ${
                          botanySeason === s.id
                            ? 'text-[#F6F2E9] shadow-xs'
                            : 'border border-[#2E3A42]/15 bg-[#FBF9F4] text-[#2E3A42] hover:bg-[#EFE9DC]'
                        }`}
                        style={
                          botanySeason === s.id
                            ? { backgroundColor: s.color }
                            : undefined
                        }
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Botanical Species Grid */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredBotany.map((plant) => (
                <article
                  key={plant.id}
                  className="xuan-card flex flex-col justify-between overflow-hidden rounded-2xl"
                >
                  <div>
                    <div
                      className="h-1.5 w-full"
                      style={{ backgroundColor: plant.accentColor || '#4D6E59' }}
                    />
                    <div className="space-y-3 p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-serif-sc text-lg font-bold text-[#181F26]">
                              {plant.name}
                            </h4>
                            {plant.isAncientTreeHighlight && (
                              <span className="seal-stamp px-1.5 py-0.5 text-[10px]">
                                古树名木
                              </span>
                            )}
                          </div>
                          {plant.botanicalName && (
                            <div className="text-[11px] italic text-[#6E787B]">
                              {plant.botanicalName}
                            </div>
                          )}
                        </div>
                        <span
                          className="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium text-white"
                          style={{ backgroundColor: plant.accentColor || '#4D6E59' }}
                        >
                          {plant.season} · {plant.bloomPeriod}
                        </span>
                      </div>

                      <div className="rounded-lg bg-[#F6F2E9]/85 px-3 py-2 text-xs text-[#2E3A42]">
                        <span className="font-medium text-[#A9382C]">文人寓意：</span>
                        {plant.symbolism}
                      </div>

                      <CitationQuote
                        itemId={plant.id}
                        raw={plant.literaryReference}
                        fallbackClassName="border-l-2 border-[#B88B4A] pl-2.5 font-serif-sc text-xs italic leading-6 text-[#6E5225]"
                      />

                      <p className="text-xs leading-6 text-[#2E3A42]/85">
                        <span className="font-medium text-[#181F26]">配植法式：</span>
                        {plant.plantingArrangement}
                      </p>
                    </div>
                  </div>

                  <div className="border-t border-[#2E3A42]/10 bg-[#F6F2E9]/45 px-5 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {plant.representativeGardens.map((gName) => (
                        <button
                          key={gName}
                          type="button"
                          onClick={() => handleJumpGarden(gName, false)}
                          className="inline-flex min-h-6 items-center gap-1 rounded border border-[#2E3A42]/15 bg-[#FBF9F4] px-2 py-0.5 text-[11px] text-[#181F26] hover:border-[#4D6E59] hover:text-[#4D6E59]"
                        >
                          <MapPin className="h-2.5 w-2.5 text-[#4D6E59]" />
                          {gName}
                        </button>
                      ))}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        {/* 6. 造景十八法 */}
        {compendiumSection === 'scenery' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {COMPENDIUM_DATA.sceneryTechniques.map((tech) => (
              <article
                key={tech.id}
                className="xuan-card flex flex-col justify-between overflow-hidden rounded-2xl p-5"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="seal-stamp px-2 py-1 text-xs">
                          {tech.name}
                        </span>
                        <span className="text-xs uppercase tracking-widest text-[#6E787B]">
                          {tech.pinyin}
                        </span>
                      </div>
                      <CitationQuote
                        itemId={tech.id}
                        raw={tech.classicalPrinciple}
                        className="mt-2"
                        fallbackClassName="border-l-2 border-[#B88B4A] pl-2.5 font-serif-sc text-sm font-medium text-[#7A342B]"
                      />
                    </div>
                    <Compass className="h-5 w-5 shrink-0 text-[#B88B4A]" />
                  </div>

                  {/* Schematic Visual Diagram */}
                  <div className="overflow-hidden rounded-xl border border-[#2E3A42]/12">
                    <SceneryDiagramSvg
                      diagramKey={tech.diagramKey}
                      name={tech.name}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="rounded-xl bg-[#F6F2E9]/75 p-3 text-xs leading-6 text-[#2E3A42]">
                      <div className="font-medium text-[#181F26]">空间机理</div>
                      <p className="mt-1">{tech.mechanism}</p>
                    </div>
                    <div className="rounded-xl bg-[#F6F2E9]/75 p-3 text-xs leading-6 text-[#2E3A42]">
                      <div className="font-medium text-[#375542]">美学效果</div>
                      <p className="mt-1">{tech.spatialEffect}</p>
                    </div>
                  </div>
                </div>

                {/* One-click Jump Examples to Real Suzhou Gardens */}
                <div className="mt-4 space-y-2 border-t border-[#2E3A42]/10 pt-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6E787B]">
                    <Sparkles className="h-3.5 w-3.5 text-[#A9382C]" />
                    苏州名园实景范例（点击一键入园体验视线构图）
                  </div>
                  <div className="space-y-2">
                    {tech.examples.map((ex, i) => {
                      const matched = findGardenByName(ex.gardenName);
                      return (
                        <div
                          key={`${ex.gardenName}-${i}`}
                          className="flex flex-col justify-between gap-2 rounded-xl border border-[#2E3A42]/10 bg-[#FBF9F4] p-3 sm:flex-row sm:items-center"
                        >
                          <div className="text-xs">
                            <div className="font-serif-sc font-semibold text-[#181F26]">
                              {ex.gardenName} · {ex.spot}
                            </div>
                            <p className="mt-0.5 leading-5 text-[#6E787B]">
                              {ex.analysis}
                            </p>
                          </div>
                          {(matched || !catalogLoaded) && (
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleJumpGarden(ex.gardenName, false)}
                                className="rounded-lg bg-[#181F26] px-2.5 py-1.5 text-[11px] font-medium text-[#F6F2E9] hover:bg-[#A9382C]"
                              >
                                进入3D赏景
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleOpenGardenDossier(ex.gardenName)}
                                className="rounded-lg border border-[#2E3A42]/20 px-2.5 py-1.5 text-[11px] font-medium text-[#2E3A42] hover:border-[#A9382C] hover:text-[#A9382C]"
                              >
                                图志
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* 7. 香山帮非遗营造技艺 */}
        {compendiumSection === 'craft' && (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-1.5">
              {CRAFT_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCraftCat(cat)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    craftCat === cat
                      ? 'bg-[#181F26] text-[#F6F2E9]'
                      : 'border border-[#2E3A42]/14 bg-[#FBF9F4] text-[#2E3A42] hover:bg-[#EFE9DC]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {filteredCraft.map((craft) => (
                <article
                  key={craft.id}
                  className="xuan-card lattice-frame flex flex-col justify-between rounded-2xl p-6"
                >
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="seal-stamp px-2 py-1 text-xs">
                          {craft.category}
                        </span>
                        <h3 className="font-serif-sc text-xl font-bold text-[#181F26]">
                          {craft.name}
                        </h3>
                      </div>
                      <span className="rounded-full border border-[#B88B4A]/40 bg-[#B88B4A]/10 px-2.5 py-0.5 text-[11px] text-[#7D5925]">
                        {craft.eraOrigin}
                      </span>
                    </div>

                    <p className="text-sm leading-7 text-[#2E3A42]/90">
                      {craft.summary}
                    </p>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-xl bg-[#F6F2E9]/80 p-3.5">
                        <div className="text-[11px] font-medium text-[#6E787B]">
                          核心绝技工法
                        </div>
                        <ul className="mt-2 space-y-1 text-xs text-[#181F26]">
                          {craft.keyTechniques.map((t) => (
                            <li key={t} className="flex items-start gap-1.5">
                              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#A9382C]" />
                              <span>{t}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="rounded-xl bg-[#F6F2E9]/80 p-3.5">
                        <div className="text-[11px] font-medium text-[#6E787B]">
                          传统规矩器物与材具
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {craft.toolsAndMaterials.map((tm) => (
                            <span
                              key={tm}
                              className="rounded border border-[#2E3A42]/14 bg-[#FBF9F4] px-2 py-0.5 text-[11px] text-[#2E3A42]"
                            >
                              {tm}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2 border-t border-[#2E3A42]/10 pt-3.5 text-xs">
                    <div className="flex items-start gap-2 text-[#2E3A42]">
                      <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B88B4A]" />
                      <div>
                        <span className="font-medium text-[#181F26]">匠师谱系：</span>
                        {craft.masterLineage}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {craft.representativeWorks.map((w) => {
                        const matched = findGardenByName(w);
                        return matched || !catalogLoaded ? (
                          <button
                            key={w}
                            type="button"
                            onClick={() => void handleJumpGarden(w, true)}
                            className="inline-flex min-h-6 items-center gap-1 rounded-md border border-[#4D6E59]/30 bg-[#4D6E59]/8 px-2.5 py-1 text-[11px] font-medium text-[#355542] hover:bg-[#4D6E59] hover:text-white"
                          >
                            <MapPin className="h-3 w-3" />
                            {w}
                          </button>
                        ) : (
                          <span
                            key={w}
                            className="rounded-md border border-[#2E3A42]/12 bg-[#F6F2E9] px-2.5 py-1 text-[11px] text-[#2E3A42]"
                          >
                            {w}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
