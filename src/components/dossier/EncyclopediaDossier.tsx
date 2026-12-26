import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  CheckCircle2,
  Circle,
  Compass,
  ExternalLink,
  Eye,
  Flower2,
  Hammer,
  Heart,
  Landmark,
  Layers,
  MapPin,
  Mountain,
  Ruler,
  ScrollText,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  OFFICIAL_UNESCO9_LANDMARKS,
  VERIFIED_PHOTO_REFS,
  type OfficialLandmarkItem,
} from '../../data/officialLandmarks';
import { useMuseumStore } from '../../store/museumStore';
import {
  GardenKnowledgeBasis,
  LandmarkCitationNote,
  getLandmarkOriginalRefs,
} from './KnowledgeCitation';
import type { GardenBlueprint } from '../../types/blueprint';
import type { GardenDossier, GardenEra, GardenRecord } from '../../types/garden';

const formatEra = (era: GardenEra) =>
  ['宋', '元', '明', '清'].includes(era) ? `${era}代` : era;

const DOSSIER_SCALE_TOOLTIP =
  '本场景为基于香山帮营造法式的程序化缩尺三维模型（非 1:1 实测点云），聚焦呈现核心池山格局与代表性亭台构筑。';

function normalizeChineseName(str: string): string {
  return str
    .replace(/[\s·・•\-—_()（）《》「」『』【】、，。：；]/g, '')
    .trim();
}

function matchOfficialLandmark(
  landmark: OfficialLandmarkItem,
  blueprint?: GardenBlueprint | null,
): { matched: boolean; via: string | null } {
  if (!blueprint) return { matched: false, via: null };
  const candidates = [landmark.name, ...(landmark.aliases ?? [])]
    .map(normalizeChineseName)
    .filter((s) => s.length >= 2);
  if (candidates.length === 0) return { matched: false, via: null };

  const haystack: Array<{ norm: string; raw: string; kind: string }> = [];
  for (const el of blueprint.elements) {
    if (el.name) haystack.push({ norm: normalizeChineseName(el.name), raw: el.name, kind: '构筑' });
    if (el.label) haystack.push({ norm: normalizeChineseName(el.label), raw: el.label, kind: '标注' });
    if (el.plaqueText) haystack.push({ norm: normalizeChineseName(el.plaqueText), raw: el.plaqueText, kind: '匾额' });
  }
  for (const vp of blueprint.viewpoints) {
    if (vp.name) haystack.push({ norm: normalizeChineseName(vp.name), raw: vp.name, kind: '机位' });
    if (vp.subtitle) haystack.push({ norm: normalizeChineseName(vp.subtitle), raw: vp.subtitle, kind: '机位' });
  }

  for (const cand of candidates) {
    for (const item of haystack) {
      if (!item.norm) continue;
      if (
        item.norm.includes(cand) ||
        (item.norm.length >= 3 && cand.includes(item.norm))
      ) {
        return { matched: true, via: `${item.kind}：${item.raw}` };
      }
    }
  }
  return { matched: false, via: null };
}

/** Real-Photo Side-by-Side Reference & Live UNESCO-9 Official Landmark Fidelity Panel */
const FidelityReferencePanel: React.FC<{
  garden: GardenRecord;
  blueprint?: GardenBlueprint | null;
  compact?: boolean;
  onViewStructureIn3D?: (structureName: string, openDeconstruct?: boolean) => void;
}> = ({ garden, blueprint, compact = false, onViewStructureIn3D }) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [garden.id]);

  const photo = VERIFIED_PHOTO_REFS[garden.id];
  const officialLandmarks = OFFICIAL_UNESCO9_LANDMARKS[garden.id];

  const scaleMetrics = useMemo(() => {
    const safeOfficial = Math.max(1, garden.areaSqm);
    if (!blueprint) {
      return {
        modelAreaSqm: null as number | null,
        officialAreaSqm: safeOfficial,
        ratioLabel: '进入三维展厅查看精确缩尺比',
        summaryLabel: `实园 ${safeOfficial.toLocaleString()}㎡`,
      };
    }
    const modelAreaSqm = Math.round(
      (blueprint.gridSize * blueprint.cellSize) ** 2,
    );
    const isExpandedGrid = modelAreaSqm > safeOfficial;
    const scaleRatioPct = Math.min(
      100,
      Math.max(0.1, Math.round((modelAreaSqm / safeOfficial) * 1000) / 10),
    );
    const ratioLabel = isExpandedGrid ? '1:1+ 展陈格网' : `${scaleRatioPct}%`;
    return {
      modelAreaSqm,
      officialAreaSqm: safeOfficial,
      ratioLabel,
      summaryLabel: `${modelAreaSqm.toLocaleString()}㎡ / ${safeOfficial.toLocaleString()}㎡ (${ratioLabel})`,
    };
  }, [blueprint, garden.areaSqm]);

  const landmarkChecks = useMemo(() => {
    if (!officialLandmarks) return null;
    const items = officialLandmarks.landmarks.map((lm) => ({
      landmark: lm,
      ...matchOfficialLandmark(lm, blueprint),
    }));
    const matchedCount = items.filter((it) => it.matched).length;
    const totalCount = items.length;
    const pct =
      totalCount > 0 ? Math.round((matchedCount / totalCount) * 100) : 0;
    return { items, matchedCount, totalCount, pct };
  }, [officialLandmarks, blueprint]);

  const fidelityTier = garden.isWorldHeritage ? '世遗重点扩建' : '名录缩尺示意';
  const hasPhoto = Boolean(photo);
  const hasChecklist = Boolean(officialLandmarks && landmarkChecks);

  return (
    <section
      aria-label="实景参考对照与保真核验"
      className="xuan-card lattice-frame overflow-hidden rounded-2xl p-4 sm:p-5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2E3A42]/10 pb-3">
        <div className="flex items-center gap-2">
          <span className="seal-stamp px-2 py-0.5 text-[11px]">实景核验</span>
          <h3 className="font-serif-sc text-base font-bold text-[#181F26]">
            实景参考对照与保真核验
          </h3>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
            garden.isWorldHeritage
              ? 'border border-[#A9382C]/35 bg-[#A9382C]/10 text-[#A9382C]'
              : 'border border-[#4D6E59]/35 bg-[#4D6E59]/10 text-[#355542]'
          }`}
        >
          {fidelityTier}
        </span>
      </div>

      {/* Scale & Fidelity Tier Summary Strip */}
      <div className="mt-3 grid grid-cols-1 gap-2 rounded-xl border border-[#B88B4A]/28 bg-[#F6F2E9]/85 p-3 sm:grid-cols-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1 text-[10px] text-[#6E787B]">
            <Ruler className="h-3 w-3 text-[#B88B4A]" />
            模型占地 / 官方面积 (缩尺比)
          </div>
          <div
            className="font-serif-sc text-xs font-bold text-[#181F26]"
            title={DOSSIER_SCALE_TOOLTIP}
          >
            {scaleMetrics.summaryLabel}
          </div>
        </div>
        <div className="space-y-0.5">
          <div className="text-[10px] text-[#6E787B]">缩尺建模层级</div>
          <div className="font-serif-sc text-xs font-bold text-[#7A5620]">
            {fidelityTier}
            {blueprint ? ` · ${blueprint.elements.length} 件苏作构件` : ''}
          </div>
        </div>
        <div className="space-y-0.5">
          <div className="text-[10px] text-[#6E787B]">营造口径说明</div>
          <div className="text-[11px] leading-4 text-[#2E3A42]/85">
            香山帮程序化缩尺模型（非 1:1 实测点云）
          </div>
        </div>
      </div>

      {/* Photo & Official Landmark Checklist Grid */}
      {(hasPhoto || hasChecklist) && (
        <div
          className={`mt-4 grid grid-cols-1 gap-4 ${
            !compact && hasPhoto && hasChecklist ? 'lg:grid-cols-12' : ''
          }`}
        >
          {/* Real-Photo Reference Card (27 verified Wikimedia Commons photos) */}
          {photo && (
            <div
              className={`flex flex-col overflow-hidden rounded-xl border border-[#2E3A42]/14 bg-[#FBF9F4] ${
                !compact && hasChecklist ? 'lg:col-span-5' : ''
              }`}
            >
              <div className="relative overflow-hidden bg-[#181F26]/8">
                {!imgFailed ? (
                  <img
                    src={photo.imageUrl}
                    alt={photo.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className={`w-full object-cover ${
                      compact ? 'h-48 sm:h-52' : 'h-56 sm:h-64'
                    }`}
                  />
                ) : (
                  <div className="flex h-44 flex-col items-center justify-center gap-2 bg-[#EFE9DC] px-4 text-center text-[#6E787B]">
                    <Camera className="h-6 w-6 text-[#B88B4A]" />
                    <div className="font-serif-sc text-xs font-semibold text-[#181F26]">
                      {photo.title}
                    </div>
                    <p className="text-[11px] leading-5">
                      当前网络暂未能加载外部 Wikimedia 图片，可点击下方链接直接访问权威原图页。
                    </p>
                  </div>
                )}
                <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-[#181F26]/78 px-2.5 py-0.5 text-[10px] font-medium text-[#F6F2E9] backdrop-blur-sm">
                  <Camera className="h-3 w-3 text-[#E5B977]" />
                  Wikimedia 权威实景摄影
                </span>
              </div>

              <div className="flex flex-1 flex-col justify-between space-y-2.5 p-3.5">
                <div className="space-y-1.5">
                  <div className="font-serif-sc text-sm font-bold text-[#181F26]">
                    {photo.title}
                  </div>
                  <p className="text-xs leading-5 text-[#2E3A42]/90">
                    {photo.caption}
                  </p>
                  <p className="rounded-lg border border-[#B88B4A]/25 bg-[#F6F2E9] px-2.5 py-1.5 text-[11px] leading-5 text-[#6E5225]">
                    实景对照提示：上图为真实园林摄影，左侧三维场景为基于香山帮营造法式的程序化缩尺空间模型，便于直观核对池山格局、建筑形制与氛围意向。
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2E3A42]/10 pt-2.5 text-[11px] text-[#6E787B]">
                  <div className="min-w-0 truncate">
                    <span>摄影：{photo.author}</span>
                    <span className="mx-1.5">·</span>
                    <span>{photo.license}</span>
                  </div>
                  <a
                    href={photo.sourcePageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 font-medium text-[#A9382C] hover:underline"
                  >
                    <span>查看 Wikimedia 权威原图</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* Live Official Landmark Coverage Checklist (UNESCO 9 Gardens) */}
          {officialLandmarks && landmarkChecks && (
            <div
              className={`flex flex-col justify-between rounded-xl border border-[#2E3A42]/14 bg-[#FBF9F4] p-3.5 sm:p-4 ${
                !compact && hasPhoto ? 'lg:col-span-7' : ''
              }`}
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-serif-sc text-sm font-bold text-[#181F26]">
                    {blueprint
                      ? `官方核心景点覆盖：${landmarkChecks.matchedCount} / ${landmarkChecks.totalCount} (${landmarkChecks.pct}%)`
                      : `官方核心景点清单（共 ${landmarkChecks.totalCount} 处）`}
                  </div>
                  {blueprint ? (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        landmarkChecks.pct === 100
                          ? 'bg-[#4D6E59]/14 text-[#355542]'
                          : 'bg-[#B88B4A]/15 text-[#7A5620]'
                      }`}
                    >
                      {landmarkChecks.pct === 100 ? '全量建构核验通过' : '实时核验中'}
                    </span>
                  ) : (
                    <span className="rounded-full bg-[#EFE9DC] px-2 py-0.5 text-[10px] text-[#6E787B]">
                      进入 3D 展厅可实时核验
                    </span>
                  )}
                </div>

                {/* Progress Bar */}
                {blueprint && (
                  <div
                    className="h-2 w-full overflow-hidden rounded-full bg-[#2E3A42]/10"
                    role="progressbar"
                    aria-valuenow={landmarkChecks.pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="官方核心景点三维模型覆盖率"
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${landmarkChecks.pct}%`,
                        backgroundColor:
                          landmarkChecks.pct === 100 ? '#4D6E59' : '#B88B4A',
                      }}
                    />
                  </div>
                )}

                {/* Landmark Pills */}
                <div className="flex flex-wrap gap-1.5">
                  {landmarkChecks.items.map(({ landmark, matched, via }) => {
                    const classicRefs = getLandmarkOriginalRefs(garden.id, landmark.name);
                    const classicNote =
                      classicRefs.length > 0 ? `（有古典出处：${classicRefs.join('、')}，见下方）` : '';
                    const tooltipText = `${landmark.zone ? `${landmark.zone} · ` : ''}${landmark.name}${
                      blueprint
                        ? matched && via
                          ? `（已匹配 ${via}）`
                          : '（当前缩尺模型暂未单列）'
                        : ''
                    }${classicNote}`;

                    if (blueprint && matched && onViewStructureIn3D) {
                      return (
                        <button
                          key={landmark.name}
                          type="button"
                          onClick={() => onViewStructureIn3D(landmark.name, false)}
                          title={`${tooltipText} — 点击在 3D 场景中高亮定位`}
                          className="inline-flex min-h-6 items-center gap-1 rounded-lg border border-[#4D6E59]/30 bg-[#4D6E59]/10 px-2 py-1 text-[11px] font-medium text-[#2A4A37] transition-colors hover:border-[#4D6E59] hover:bg-[#4D6E59] hover:text-white"
                        >
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                          <span>{landmark.name}</span>
                          {classicRefs.length > 0 && (
                            <span className="rounded bg-[#A9382C]/12 px-1 text-[10px] font-medium leading-4 text-[#7A342B]">
                              古典出处
                            </span>
                          )}
                        </button>
                      );
                    }

                    return (
                      <span
                        key={landmark.name}
                        title={tooltipText}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] ${
                          blueprint && matched
                            ? 'border border-[#4D6E59]/30 bg-[#4D6E59]/10 font-medium text-[#2A4A37]'
                            : 'border border-dashed border-[#2E3A42]/22 bg-[#F6F2E9]/70 text-[#6E787B]'
                        }`}
                      >
                        {blueprint && matched ? (
                          <CheckCircle2 className="h-3 w-3 shrink-0 text-[#4D6E59]" />
                        ) : (
                          <Circle className="h-3 w-3 shrink-0 opacity-60" />
                        )}
                        <span>{landmark.name}</span>
                        {classicRefs.length > 0 && (
                          <span className="rounded bg-[#A9382C]/12 px-1 text-[10px] font-medium leading-4 text-[#7A342B]">
                            古典出处
                          </span>
                        )}
                      </span>
                    );
                  })}
                </div>

                {/* 知识库古典出处（仅原典原文直述景点；当前 118 处景点中仅沧浪亭有） */}
                <LandmarkCitationNote gardenId={garden.id} landmarks={landmarkChecks.items.map((it) => it.landmark)} />
              </div>

              {/* Official Source & Area Note Footnote */}
              <div className="mt-3 space-y-1 border-t border-[#2E3A42]/10 pt-2.5 text-[10px] leading-4 text-[#6E787B]">
                <div>
                  <span className="font-medium text-[#2E3A42]">官方依据：</span>
                  {officialLandmarks.officialSource}
                </div>
                <div>
                  <span className="font-medium text-[#2E3A42]">面积口径：</span>
                  {officialLandmarks.officialAreaNote}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export interface EncyclopediaDossierProps {
  garden: GardenRecord;
  blueprint?: GardenBlueprint | null;
  initialSection?: keyof GardenDossier;
  compact?: boolean;
  onViewStructureIn3D?: (structureName: string, openDeconstruct?: boolean) => void;
  onLaunchTour?: () => void;
  onLaunchDeconstruct?: () => void;
  onLaunchStudio?: () => void;
}

interface ChapterMeta {
  id: keyof GardenDossier;
  numeral: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const DOSSIER_CHAPTERS: ChapterMeta[] = [
  { id: 'history', numeral: '一', label: '历史沿革与园主文脉', shortLabel: '历史沿革', icon: ScrollText },
  { id: 'architecture', numeral: '二', label: '建筑形制与结构营造', shortLabel: '建筑形制', icon: Landmark },
  { id: 'botany', numeral: '三', label: '园林植被与四时花木', shortLabel: '四时花木', icon: Flower2 },
  { id: 'scenery', numeral: '四', label: '园景造型与造园理法', shortLabel: '造园理法', icon: Eye },
  { id: 'literature', numeral: '五', label: '匾额楹联与诗词文脉', shortLabel: '匾额诗词', icon: BookOpen },
  { id: 'layout', numeral: '六', label: '空间格局与游线赏析', shortLabel: '空间游线', icon: Compass },
  { id: 'hydroRockery', numeral: '七', label: '水系山石与叠石工艺', shortLabel: '叠山理水', icon: Mountain },
  { id: 'conservation', numeral: '八', label: '保护传承与游览贴士', shortLabel: '保护传承', icon: ShieldCheck },
];

/** Custom SVG Spatial Proportion Ring Chart */
const SpatialProportionRing: React.FC<{
  ratios: GardenRecord['ratios'];
  size?: number;
}> = ({ ratios, size = 148 }) => {
  const total =
    Math.max(1, ratios.water + ratios.architecture + ratios.greenery + ratios.rockery);
  const r = 52;
  const circumference = 2 * Math.PI * r;

  const segments = [
    { key: 'water', label: '水体', value: ratios.water, color: '#5C7F84' },
    { key: 'architecture', label: '建筑', value: ratios.architecture, color: '#A9382C' },
    { key: 'greenery', label: '花木', value: ratios.greenery, color: '#4D6E59' },
    { key: 'rockery', label: '叠山', value: ratios.rockery, color: '#B88B4A' },
  ];

  let accumulated = 0;

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <svg
        width={size}
        height={size}
        viewBox="0 0 140 140"
        className="shrink-0"
        role="img"
        aria-label="园林四要素空间占比环图"
      >
        <circle
          cx="70"
          cy="70"
          r={r}
          fill="none"
          stroke="rgba(46,58,66,0.1)"
          strokeWidth="15"
        />
        {segments.map((seg) => {
          const frac = seg.value / total;
          const dash = frac * circumference;
          const offset = -accumulated * circumference;
          accumulated += frac;
          return (
            <circle
              key={seg.key}
              cx="70"
              cy="70"
              r={r}
              fill="none"
              stroke={seg.color}
              strokeWidth="15"
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={offset}
              transform="rotate(-90 70 70)"
            />
          );
        })}
        <text
          x="70"
          y="66"
          textAnchor="middle"
          fontSize="12"
          fontWeight="700"
          fill="#181F26"
        >
          空间构成
        </text>
        <text
          x="70"
          y="82"
          textAnchor="middle"
          fontSize="10"
          fill="#6E787B"
        >
          四要素比例
        </text>
      </svg>

      <div className="grid w-full grid-cols-2 gap-2.5">
        {segments.map((seg) => (
          <div
            key={seg.key}
            className="flex items-center justify-between rounded-lg border border-[#2E3A42]/12 bg-[#FBF9F4] px-3 py-2"
          >
            <div className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: seg.color }}
              />
              <span className="text-xs text-[#2E3A42]">{seg.label}</span>
            </div>
            <span className="font-serif-sc text-sm font-bold text-[#181F26]">
              {seg.value}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const EncyclopediaDossier: React.FC<EncyclopediaDossierProps> = ({
  garden,
  blueprint,
  initialSection = 'history',
  compact = false,
  onViewStructureIn3D,
  onLaunchTour,
  onLaunchDeconstruct,
  onLaunchStudio,
}) => {
  const [activeChapter, setActiveChapter] =
    useState<keyof GardenDossier>(initialSection);
  const [readAllMode, setReadAllMode] = useState<boolean>(!compact);
  const sectionRefs = useRef<Partial<Record<keyof GardenDossier, HTMLElement | null>>>({});

  useEffect(() => {
    setActiveChapter(initialSection);
  }, [initialSection, garden.id]);

  const handleSelectChapter = (chapterId: keyof GardenDossier) => {
    setActiveChapter(chapterId);
    if (readAllMode) {
      const el = sectionRefs.current[chapterId];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  const shouldShow = (chapterId: keyof GardenDossier) =>
    readAllMode || activeChapter === chapterId;

  const { dossier } = garden;
  const modelScaleInfo = blueprint
    ? (() => {
        const modelAreaSqm = Math.round(
          (blueprint.gridSize * blueprint.cellSize) ** 2,
        );
        const safeOfficial = Math.max(1, garden.areaSqm);
        const isExpandedGrid = modelAreaSqm > safeOfficial;
        const scaleRatioPct = Math.min(
          100,
          Math.max(0.1, Math.round((modelAreaSqm / safeOfficial) * 1000) / 10),
        );
        const suffix = isExpandedGrid ? '1:1+ 展陈格网' : `${scaleRatioPct}%`;
        return {
          modelAreaSqm,
          label: `缩尺营造 · 模型 ${modelAreaSqm.toLocaleString()}㎡ / 实园 ${safeOfficial.toLocaleString()}㎡ (${suffix})`,
        };
      })()
    : null;

  return (
    <div className={compact ? 'space-y-4' : 'mx-auto max-w-[1260px] space-y-6'}>
      {/* In compact side-by-side drawer, surface Real-Photo Reference & Landmark Checklist immediately at the top */}
      {compact && (
        <>
          <FidelityReferencePanel
            garden={garden}
            blueprint={blueprint}
            compact={true}
            onViewStructureIn3D={onViewStructureIn3D}
          />
          <GardenKnowledgeBasis gardenName={garden.name} compact />
        </>
      )}

      {/* Monograph Title Banner */}
      <header className="xuan-card lattice-frame relative overflow-hidden rounded-2xl p-5 sm:p-7">
        <div
          className="pointer-events-none absolute right-0 top-0 h-full w-2"
          style={{ backgroundColor: garden.colorAccent || '#A9382C' }}
        />

        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {garden.isWorldHeritage ? (
                <span className="seal-stamp px-2.5 py-1 text-xs">世界文化遗产</span>
              ) : (
                <span className="seal-stamp-outline px-2 py-0.5 text-[11px]">
                  {garden.heritageLevel}
                </span>
              )}
              <span className="rounded border border-[#B88B4A]/40 bg-[#B88B4A]/10 px-2 py-0.5 text-[11px] font-medium text-[#7D5925]">
                第{garden.batch}批《苏州园林名录》
              </span>
              <span className="rounded bg-[#EFE9DC] px-2 py-0.5 text-[11px] text-[#2E3A42]">
                {formatEra(garden.era)} · {garden.district}
              </span>
              <span className="rounded bg-[#4D6E59]/10 px-2 py-0.5 text-[11px] text-[#355542]">
                {garden.spatialArchetype}
              </span>
            </div>

            <div className="flex flex-wrap items-baseline gap-3">
              <h2
                className={`font-serif-sc font-bold tracking-wide text-[#181F26] ${
                  compact ? 'text-2xl' : 'text-3xl sm:text-4xl'
                }`}
              >
                {garden.name}
              </h2>
              {garden.alias && (
                <span className="text-xs text-[#6E787B]">又名：{garden.alias}</span>
              )}
              <span className="text-xs uppercase tracking-widest text-[#6E787B]">
                {garden.pinyin}
              </span>
            </div>

            <p className="font-serif-sc text-sm font-medium text-[#A9382C]">
              「{garden.tagline}」
            </p>
            <p className="max-w-3xl text-sm leading-7 text-[#2E3A42]/90">
              {garden.summary}
            </p>

            {/* Transparent Scale & Craft Fidelity Disclosure Pill */}
            <div className="pt-0.5">
              <span
                title={DOSSIER_SCALE_TOOLTIP}
                className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-lg border border-[#B88B4A]/35 bg-[#B88B4A]/10 px-2.5 py-1 text-[11px] font-medium text-[#7A5620]"
              >
                <Ruler className="h-3.5 w-3.5 shrink-0 text-[#B88B4A]" />
                <span>
                  {modelScaleInfo
                    ? modelScaleInfo.label
                    : `三维展陈：香山帮程序化缩尺营造模型 · 实园占地 ${garden.areaSqm.toLocaleString()}㎡（非 1:1 实测点云）`}
                </span>
              </span>
            </div>
          </div>

          {/* Quick Actions & Metadata */}
          <div className="flex shrink-0 flex-col gap-3 lg:items-end">
            <div className="flex flex-wrap gap-2">
              {onLaunchTour && (
                <button
                  type="button"
                  onClick={onLaunchTour}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#181F26] px-3.5 py-2 text-xs font-medium text-[#F6F2E9] transition-colors hover:bg-[#A9382C]"
                >
                  <Eye className="h-3.5 w-3.5" />
                  3D 沉浸游览
                </button>
              )}
              {onLaunchDeconstruct && (
                <button
                  type="button"
                  onClick={onLaunchDeconstruct}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#A9382C]/40 bg-[#A9382C]/8 px-3.5 py-2 text-xs font-medium text-[#A9382C] transition-colors hover:bg-[#A9382C] hover:text-white"
                >
                  <Layers className="h-3.5 w-3.5" />
                  建筑拆解
                </button>
              )}
              {onLaunchStudio && (
                <button
                  type="button"
                  onClick={onLaunchStudio}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#4D6E59]/40 bg-[#4D6E59]/10 px-3.5 py-2 text-xs font-medium text-[#355542] transition-colors hover:bg-[#4D6E59] hover:text-white"
                >
                  <Hammer className="h-3.5 w-3.5" />
                  DIY 改建
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-[#2E3A42]/12 bg-[#F6F2E9]/75 px-3 py-1.5">
                <div className="text-[10px] text-[#6E787B]">占地规模</div>
                <div className="font-serif-sc text-xs font-bold text-[#181F26]">
                  {garden.areaSqm.toLocaleString()} ㎡
                </div>
              </div>
              <div className="rounded-lg border border-[#2E3A42]/12 bg-[#F6F2E9]/75 px-3 py-1.5">
                <div className="text-[10px] text-[#6E787B]">叠山石材</div>
                <div className="font-serif-sc text-xs font-bold text-[#181F26]">
                  {garden.rockeryType}
                </div>
              </div>
              <div className="rounded-lg border border-[#2E3A42]/12 bg-[#F6F2E9]/75 px-3 py-1.5">
                <div className="text-[10px] text-[#6E787B]">开放状态</div>
                <div className="font-serif-sc text-xs font-bold text-[#355542]">
                  {garden.openStatus}
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Full-mode highlighted Real-Photo Reference & Live Official Landmark Fidelity Card */}
      {!compact && (
        <FidelityReferencePanel
          garden={garden}
          blueprint={blueprint}
          compact={false}
          onViewStructureIn3D={onViewStructureIn3D}
        />
      )}

      {/* 知识库「古典依据」（仅 GARDEN_KB_LINKS 有记录的园林渲染） */}
      {!compact && <GardenKnowledgeBasis gardenName={garden.name} />}

      {/* Chapter Navigation Bar */}
      <div className="sticky top-0 z-20 rounded-xl border border-[#2E3A42]/14 bg-[#F6F2E9]/95 p-2 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {DOSSIER_CHAPTERS.map((ch) => {
              const Icon = ch.icon;
              const isActive = activeChapter === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  aria-pressed={isActive}
                  title={`跳转至第${ch.numeral}章：${ch.label}`}
                  onClick={() => handleSelectChapter(ch.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition-all ${
                    isActive
                      ? 'bg-[#181F26] font-medium text-[#F6F2E9]'
                      : 'text-[#2E3A42] hover:bg-[#EFE9DC]'
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${
                      isActive ? 'text-[#E5B977]' : 'text-[#6E787B]'
                    }`}
                  />
                  <span>{compact ? ch.shortLabel : `${ch.numeral}·${ch.shortLabel}`}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setReadAllMode((v) => !v)}
            className="shrink-0 rounded-lg border border-[#2E3A42]/18 bg-[#FBF9F4] px-2.5 py-1.5 text-[11px] font-medium text-[#2E3A42] hover:border-[#A9382C] hover:text-[#A9382C]"
          >
            {readAllMode ? '切换分章精读' : '展开八维全卷'}
          </button>
        </div>
      </div>

      {/* Eight Monograph Chapters */}
      <div className="space-y-6">
        {/* Chapter 1: 历史沿革与园主文脉 */}
        {shouldShow('history') && (
          <section
            ref={(el) => {
              sectionRefs.current.history = el;
            }}
            className="xuan-card scroll-mt-20 rounded-2xl p-5 sm:p-6"
          >
            <div className="flex items-center gap-2.5 border-b border-[#2E3A42]/10 pb-3">
              <span className="seal-stamp h-6 w-6 text-xs">一</span>
              <h3 className="font-serif-sc text-lg font-bold text-[#181F26]">
                历史沿革与园主文脉
              </h3>
              <span className="ml-auto text-xs text-[#6E787B]">
                始建：{garden.foundedYear}
              </span>
            </div>

            <div className="mt-4 space-y-4">
              <p className="text-sm leading-7 text-[#2E3A42]/90">
                {dossier.history.overview}
              </p>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-xl bg-[#F6F2E9]/85 p-4">
                  <div className="text-xs font-medium text-[#A9382C]">
                    历代园主与营建脉络
                  </div>
                  <p className="mt-1.5 text-xs leading-6 text-[#2E3A42]">
                    {dossier.history.founders}
                  </p>
                </div>
                <div className="rounded-xl bg-[#F6F2E9]/85 p-4">
                  <div className="text-xs font-medium text-[#355542]">
                    文化地位与园林史价值
                  </div>
                  <p className="mt-1.5 text-xs leading-6 text-[#2E3A42]">
                    {dossier.history.culturalSignificance}
                  </p>
                </div>
              </div>

              {dossier.history.timeline.length > 0 && (
                <div className="pt-2">
                  <div className="mb-3 text-xs font-medium text-[#6E787B]">
                    纪年大事记
                  </div>
                  <ol className="relative space-y-3 border-l-2 border-[#B88B4A]/45 pl-5">
                    {dossier.history.timeline.map((item, idx) => (
                      <li key={idx} className="relative text-xs leading-6">
                        <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-[#FBF9F4] bg-[#A9382C]" />
                        <span className="font-serif-sc font-bold text-[#181F26]">
                          {item.year}
                        </span>
                        <span className="mx-2 text-[#B88B4A]">—</span>
                        <span className="text-[#2E3A42]/90">{item.event}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Chapter 2: 建筑形制与结构营造 */}
        {shouldShow('architecture') && (
          <section
            ref={(el) => {
              sectionRefs.current.architecture = el;
            }}
            className="xuan-card scroll-mt-20 rounded-2xl p-5 sm:p-6"
          >
            <div className="flex items-center gap-2.5 border-b border-[#2E3A42]/10 pb-3">
              <span className="seal-stamp h-6 w-6 text-xs">二</span>
              <h3 className="font-serif-sc text-lg font-bold text-[#181F26]">
                建筑形制与结构营造
              </h3>
              <div className="ml-auto flex flex-wrap gap-1">
                {dossier.architecture.roofStyles.map((rs) => (
                  <span
                    key={rs}
                    className="rounded border border-[#B88B4A]/40 bg-[#B88B4A]/10 px-2 py-0.5 text-[11px] text-[#7D5925]"
                  >
                    {rs}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-4 space-y-4">
              <p className="text-sm leading-7 text-[#2E3A42]/90">
                {dossier.architecture.overview}
              </p>

              {/* Key Structures with Direct 3D View Links */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {dossier.architecture.keyStructures.map((st, idx) => (
                  <div
                    key={`${st.name}-${idx}`}
                    className="flex flex-col justify-between rounded-xl border border-[#2E3A42]/12 bg-[#F6F2E9]/70 p-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-serif-sc text-base font-bold text-[#181F26]">
                          {st.name}
                        </h4>
                        <span className="rounded bg-[#181F26]/8 px-2 py-0.5 text-[10px] font-medium text-[#2E3A42]">
                          {st.kind}
                        </span>
                      </div>
                      <p className="text-xs leading-6 text-[#2E3A42]/88">
                        {st.description}
                      </p>
                      {st.highlight && (
                        <div className="rounded-md border border-[#B88B4A]/30 bg-[#FBF9F4] px-2.5 py-1.5 text-[11px] text-[#7A5722]">
                          <Sparkles className="mr-1 inline h-3 w-3 text-[#B88B4A]" />
                          营造亮点：{st.highlight}
                        </div>
                      )}
                    </div>

                    {onViewStructureIn3D && (
                      <div className="mt-3 flex items-center gap-2 border-t border-[#2E3A42]/10 pt-2.5">
                        <button
                          type="button"
                          onClick={() => onViewStructureIn3D(st.name, false)}
                          className="inline-flex min-h-6 items-center gap-1 rounded-md bg-[#181F26] px-2.5 py-1 text-[11px] font-medium text-[#F6F2E9] hover:bg-[#4D6E59]"
                        >
                          <Eye className="h-3 w-3" />
                          在3D中查看此构筑
                        </button>
                        <button
                          type="button"
                          onClick={() => onViewStructureIn3D(st.name, true)}
                          className="inline-flex min-h-6 items-center gap-1 rounded-md border border-[#A9382C]/35 bg-[#A9382C]/8 px-2.5 py-1 text-[11px] font-medium text-[#A9382C] hover:bg-[#A9382C] hover:text-white"
                        >
                          <Layers className="h-3 w-3" />
                          解剖结构
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {dossier.architecture.craftHighlights.length > 0 && (
                <div className="rounded-xl border border-[#2E3A42]/10 bg-[#FBF9F4] p-4">
                  <div className="text-xs font-medium text-[#6E787B]">
                    苏作营造细节提要
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {dossier.architecture.craftHighlights.map((ch) => (
                      <span
                        key={ch}
                        className="rounded-lg border border-[#2E3A42]/14 bg-[#F6F2E9] px-2.5 py-1 text-xs text-[#2E3A42]"
                      >
                        {ch}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Chapter 3: 园林植被与四时花木 */}
        {shouldShow('botany') && (
          <section
            ref={(el) => {
              sectionRefs.current.botany = el;
            }}
            className="xuan-card scroll-mt-20 rounded-2xl p-5 sm:p-6"
          >
            <div className="flex items-center gap-2.5 border-b border-[#2E3A42]/10 pb-3">
              <span className="seal-stamp h-6 w-6 text-xs">三</span>
              <h3 className="font-serif-sc text-lg font-bold text-[#181F26]">
                园林植被与四时花木
              </h3>
            </div>

            <div className="mt-4 space-y-4">
              <p className="text-sm leading-7 text-[#2E3A42]/90">
                {dossier.botany.overview}
              </p>

              {/* Four-Season Palette Cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: '春 · 芳菲', text: dossier.botany.fourSeasonPalette.spring, color: '#4D6E59', bg: '#EDF4EF' },
                  { label: '夏 · 清荫', text: dossier.botany.fourSeasonPalette.summer, color: '#3E7A74', bg: '#EBF4F3' },
                  { label: '秋 · 枫桂', text: dossier.botany.fourSeasonPalette.autumn, color: '#B86A35', bg: '#F8EFE6' },
                  { label: '冬 · 岁寒', text: dossier.botany.fourSeasonPalette.winter, color: '#A9382C', bg: '#F7ECEA' },
                ].map((s) => (
                  <div
                    key={s.label}
                    className="rounded-xl border border-[#2E3A42]/10 p-3.5"
                    style={{ backgroundColor: s.bg }}
                  >
                    <div
                      className="font-serif-sc text-xs font-bold"
                      style={{ color: s.color }}
                    >
                      {s.label}
                    </div>
                    <p className="mt-1.5 text-xs leading-6 text-[#2E3A42]">
                      {s.text}
                    </p>
                  </div>
                ))}
              </div>

              {/* Signature Plants */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {dossier.botany.signaturePlants.map((plant, idx) => (
                  <div
                    key={`${plant.name}-${idx}`}
                    className="rounded-xl border border-[#2E3A42]/12 bg-[#F6F2E9]/75 p-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-serif-sc text-sm font-bold text-[#181F26]">
                        {plant.name}
                      </span>
                      <span className="rounded-full bg-[#4D6E59]/12 px-2 py-0.5 text-[10px] font-medium text-[#355542]">
                        {plant.season}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-5 text-[#6E787B]">
                      {plant.symbolism}
                    </p>
                  </div>
                ))}
              </div>

              {dossier.botany.ancientTrees.length > 0 && (
                <div className="rounded-xl border border-[#4D6E59]/25 bg-[#4D6E59]/6 p-4">
                  <div className="text-xs font-semibold text-[#355542]">
                    名木古树档案
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {dossier.botany.ancientTrees.map((tree) => (
                      <span
                        key={tree}
                        className="rounded-lg border border-[#4D6E59]/30 bg-[#FBF9F4] px-2.5 py-1 text-xs text-[#181F26]"
                      >
                        {tree}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Chapter 4: 园景造型与造园理法 */}
        {shouldShow('scenery') && (
          <section
            ref={(el) => {
              sectionRefs.current.scenery = el;
            }}
            className="xuan-card scroll-mt-20 rounded-2xl p-5 sm:p-6"
          >
            <div className="flex items-center gap-2.5 border-b border-[#2E3A42]/10 pb-3">
              <span className="seal-stamp h-6 w-6 text-xs">四</span>
              <h3 className="font-serif-sc text-lg font-bold text-[#181F26]">
                园景造型与造园理法
              </h3>
            </div>

            <div className="mt-4 space-y-4">
              <p className="text-sm leading-7 text-[#2E3A42]/90">
                {dossier.scenery.overview}
              </p>

              <div className="rounded-xl border-l-4 border-[#B88B4A] bg-[#F6F2E9]/90 px-4 py-3 text-xs leading-6 text-[#2E3A42]">
                <span className="font-serif-sc font-bold text-[#7D5925]">
                  空间节奏与开合韵律：
                </span>
                {dossier.scenery.spatialRhythm}
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {dossier.scenery.techniques.map((tech, idx) => (
                  <div
                    key={`${tech.name}-${idx}`}
                    className="rounded-xl border border-[#2E3A42]/12 bg-[#FBF9F4] p-3.5"
                  >
                    <span className="seal-stamp-outline px-2 py-0.5 text-[11px]">
                      {tech.name}
                    </span>
                    <p className="mt-2 text-xs leading-6 text-[#2E3A42]/90">
                      {tech.example}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-[#F6F2E9]/75 p-3.5">
                  <div className="text-[11px] font-medium text-[#6E787B]">
                    苏式花街铺地纹样
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {dossier.scenery.pavingPatterns.map((p) => (
                      <span
                        key={p}
                        className="rounded border border-[#2E3A42]/15 bg-[#FBF9F4] px-2 py-0.5 text-xs text-[#181F26]"
                      >
                        {p}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl bg-[#F6F2E9]/75 p-3.5">
                  <div className="text-[11px] font-medium text-[#6E787B]">
                    粉墙漏窗与格扇花纹
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {dossier.scenery.latticeMotifs.map((l) => (
                      <span
                        key={l}
                        className="rounded border border-[#2E3A42]/15 bg-[#FBF9F4] px-2 py-0.5 text-xs text-[#181F26]"
                      >
                        {l}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Chapter 5: 匾额楹联与诗词文脉 */}
        {shouldShow('literature') && (
          <section
            ref={(el) => {
              sectionRefs.current.literature = el;
            }}
            className="xuan-card scroll-mt-20 rounded-2xl p-5 sm:p-6"
          >
            <div className="flex items-center gap-2.5 border-b border-[#2E3A42]/10 pb-3">
              <span className="seal-stamp h-6 w-6 text-xs">五</span>
              <h3 className="font-serif-sc text-lg font-bold text-[#181F26]">
                匾额楹联与诗词文脉
              </h3>
            </div>

            <div className="mt-4 space-y-5">
              {/* Classical Carved Plaques (匾额) */}
              {dossier.literature.plaques.length > 0 && (
                <div>
                  <div className="mb-2.5 text-xs font-medium text-[#6E787B]">
                    名匾题额
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {dossier.literature.plaques.map((plaque, idx) => (
                      <div
                        key={`${plaque.text}-${idx}`}
                        className="overflow-hidden rounded-xl border border-[#B88B4A]/40 bg-[#FBF9F4]"
                      >
                        <div className="flex items-center justify-between bg-[#1F272E] px-4 py-3 text-[#F6F2E9]">
                          <span className="font-serif-sc text-lg font-bold tracking-[0.22em] text-[#F1D59B]">
                            {plaque.text}
                          </span>
                          <span className="seal-stamp h-5 w-5 text-[10px]">匾</span>
                        </div>
                        <div className="space-y-1 p-3.5 text-xs">
                          <div className="font-medium text-[#A9382C]">
                            悬于：{plaque.location}
                          </div>
                          <p className="leading-5 text-[#2E3A42]/88">
                            {plaque.meaning}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Classical Vertical Couplets (楹联) */}
              {dossier.literature.couplets.length > 0 && (
                <div>
                  <div className="mb-2.5 text-xs font-medium text-[#6E787B]">
                    厅堂楹联
                  </div>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {dossier.literature.couplets.map((cp, idx) => (
                      <div
                        key={idx}
                        className="flex flex-col justify-between rounded-xl border border-[#2E3A42]/14 bg-[#F4EFE4] p-4"
                      >
                        <div className="flex items-center justify-center gap-6 py-2">
                          <div className="vertical-text max-h-56 rounded border border-[#B88B4A]/45 bg-[#FBF9F4] px-3 py-3 font-serif-sc text-sm font-semibold text-[#181F26] shadow-2xs">
                            {cp.upper}
                          </div>
                          <div className="flex flex-col items-center gap-2">
                            <span className="seal-stamp px-1.5 py-1 text-[10px]">
                              楹联
                            </span>
                            <span className="text-[11px] text-[#6E787B]">
                              {cp.location}
                            </span>
                          </div>
                          <div className="vertical-text max-h-56 rounded border border-[#B88B4A]/45 bg-[#FBF9F4] px-3 py-3 font-serif-sc text-sm font-semibold text-[#181F26] shadow-2xs">
                            {cp.lower}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Classical Poems (题咏诗词) */}
              {dossier.literature.poems.length > 0 && (
                <div>
                  <div className="mb-2.5 text-xs font-medium text-[#6E787B]">
                    历代题咏
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {dossier.literature.poems.map((poem, idx) => (
                      <blockquote
                        key={idx}
                        className="rounded-xl border border-[#2E3A42]/12 bg-[#F6F2E9]/85 p-4"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-serif-sc text-sm font-bold text-[#181F26]">
                            《{poem.title}》
                          </span>
                          <span className="text-xs text-[#6E787B]">
                            {poem.author}
                          </span>
                        </div>
                        <p className="mt-2 whitespace-pre-line font-serif-sc text-sm leading-7 text-[#2E3A42]">
                          {poem.excerpt}
                        </p>
                      </blockquote>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Chapter 6: 空间格局与游线赏析 */}
        {shouldShow('layout') && (
          <section
            ref={(el) => {
              sectionRefs.current.layout = el;
            }}
            className="xuan-card scroll-mt-20 rounded-2xl p-5 sm:p-6"
          >
            <div className="flex items-center gap-2.5 border-b border-[#2E3A42]/10 pb-3">
              <span className="seal-stamp h-6 w-6 text-xs">六</span>
              <h3 className="font-serif-sc text-lg font-bold text-[#181F26]">
                空间格局与游线赏析
              </h3>
              <span className="ml-auto rounded bg-[#4D6E59]/12 px-2 py-0.5 text-xs font-medium text-[#355542]">
                {garden.spatialArchetype}
              </span>
            </div>

            <div className="mt-4 space-y-5">
              <p className="text-sm leading-7 text-[#2E3A42]/90">
                {dossier.layout.overview}
              </p>

              {/* Spatial Proportion Ring */}
              <div className="rounded-xl border border-[#2E3A42]/12 bg-[#F6F2E9]/70 p-4">
                <SpatialProportionRing ratios={garden.ratios} />
              </div>

              {/* Zones */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {dossier.layout.zones.map((z, idx) => (
                  <div
                    key={`${z.name}-${idx}`}
                    className="rounded-xl border border-[#2E3A42]/12 bg-[#FBF9F4] p-3.5"
                  >
                    <div className="font-serif-sc text-sm font-bold text-[#181F26]">
                      {z.name}
                    </div>
                    <p className="mt-1 text-xs leading-5 text-[#6E787B]">
                      {z.character}
                    </p>
                  </div>
                ))}
              </div>

              {/* Classic Touring Route */}
              <div>
                <div className="mb-2 text-xs font-medium text-[#6E787B]">
                  推荐游园动线（步移景异）
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {dossier.layout.touringRoute.map((stop, idx) => (
                    <React.Fragment key={`${stop}-${idx}`}>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2E3A42]/15 bg-[#FBF9F4] px-3 py-1 text-xs font-medium text-[#181F26]">
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#A9382C] text-[10px] text-white">
                          {idx + 1}
                        </span>
                        {stop}
                      </span>
                      {idx < dossier.layout.touringRoute.length - 1 && (
                        <span className="text-[#B88B4A]">→</span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </div>

              <div className="rounded-xl bg-[#F6F2E9]/85 p-3.5 text-xs leading-6 text-[#2E3A42]">
                <span className="font-medium text-[#181F26]">视线与轴线赏析：</span>
                {dossier.layout.sightlineNotes}
                {blueprint && blueprint.sightlines.length > 0 && (
                  <span className="ml-2 text-[#4D6E59]">
                    （三维模型含 {blueprint.sightlines.length} 条可交互透视线分析）
                  </span>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Chapter 7: 水系山石与叠石工艺 */}
        {shouldShow('hydroRockery') && (
          <section
            ref={(el) => {
              sectionRefs.current.hydroRockery = el;
            }}
            className="xuan-card scroll-mt-20 rounded-2xl p-5 sm:p-6"
          >
            <div className="flex items-center gap-2.5 border-b border-[#2E3A42]/10 pb-3">
              <span className="seal-stamp h-6 w-6 text-xs">七</span>
              <h3 className="font-serif-sc text-lg font-bold text-[#181F26]">
                水系山石与叠石工艺
              </h3>
              <span className="ml-auto rounded bg-[#5C7F84]/15 px-2.5 py-0.5 text-xs font-medium text-[#37595E]">
                {garden.rockeryType}
              </span>
            </div>

            <div className="mt-4 space-y-4">
              <p className="text-sm leading-7 text-[#2E3A42]/90">
                {dossier.hydroRockery.overview}
              </p>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="rounded-xl bg-[#EAF1F2] p-4">
                  <div className="text-xs font-bold text-[#37595E]">理水布局</div>
                  <p className="mt-1.5 text-xs leading-6 text-[#2E3A42]">
                    {dossier.hydroRockery.waterSystem}
                  </p>
                </div>
                <div className="rounded-xl bg-[#F3EFE6] p-4">
                  <div className="text-xs font-bold text-[#7A5722]">叠山佳作</div>
                  <p className="mt-1.5 text-xs leading-6 text-[#2E3A42]">
                    {dossier.hydroRockery.rockeryMasterwork}
                  </p>
                </div>
                <div className="rounded-xl bg-[#EFECE8] p-4">
                  <div className="text-xs font-bold text-[#2E3A42]">叠石工法</div>
                  <p className="mt-1.5 text-xs leading-6 text-[#2E3A42]">
                    {dossier.hydroRockery.stoneCraft}
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Chapter 8: 保护传承与游览贴士 */}
        {shouldShow('conservation') && (
          <section
            ref={(el) => {
              sectionRefs.current.conservation = el;
            }}
            className="xuan-card scroll-mt-20 rounded-2xl p-5 sm:p-6"
          >
            <div className="flex items-center gap-2.5 border-b border-[#2E3A42]/10 pb-3">
              <span className="seal-stamp h-6 w-6 text-xs">八</span>
              <h3 className="font-serif-sc text-lg font-bold text-[#181F26]">
                保护传承与游览贴士
              </h3>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="rounded-xl border border-[#2E3A42]/12 bg-[#F6F2E9]/70 p-4">
                <div className="text-xs font-bold text-[#A9382C]">保护级别与修缮</div>
                <p className="mt-1.5 text-xs leading-6 text-[#2E3A42]">
                  {dossier.conservation.protectionNotes}
                </p>
              </div>
              <div className="rounded-xl border border-[#2E3A42]/12 bg-[#F6F2E9]/70 p-4">
                <div className="text-xs font-bold text-[#355542]">匠艺师承脉络</div>
                <p className="mt-1.5 text-xs leading-6 text-[#2E3A42]">
                  {dossier.conservation.craftsmanLineage}
                </p>
              </div>
              <div className="rounded-xl border border-[#2E3A42]/12 bg-[#F6F2E9]/70 p-4">
                <div className="text-xs font-bold text-[#7A5722]">赏园与寻访贴士</div>
                <p className="mt-1.5 text-xs leading-6 text-[#2E3A42]">
                  {dossier.conservation.visitingTips}
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2E3A42]/10 bg-[#FBF9F4] px-4 py-3 text-xs text-[#6E787B]">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-[#A9382C]" />
                {garden.district} · {garden.address}
              </span>
              <span>
                北纬 {garden.coordinates.lat.toFixed(4)}° · 东经{' '}
                {garden.coordinates.lng.toFixed(4)}°
              </span>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

export interface DossierSlideOverProps {
  blueprint?: GardenBlueprint | null;
}

/**
 * Slide-over Monograph Drawer triggered whenever `openDossier(id)` is called
 * from MuseumHome or GardenCatalog.
 */
export const DossierSlideOver: React.FC<DossierSlideOverProps> = ({
  blueprint = null,
}) => {
  const {
    gardenById,
    catalogLoaded,
    catalogError,
    ensureCatalogLoaded,
    dossierOpen,
    dossierGardenId,
    dossierSection,
    closeDossier,
    openGardenInImmerse,
    openGardenInStudio,
    isFavoriteGarden,
    toggleFavoriteGarden,
  } = useMuseumStore();

  useEffect(() => {
    if (dossierOpen && dossierGardenId && !gardenById[dossierGardenId] && !catalogLoaded) {
      void ensureCatalogLoaded().catch(() => {});
    }
  }, [dossierOpen, dossierGardenId, gardenById, catalogLoaded, ensureCatalogLoaded]);

  useEffect(() => {
    if (!dossierOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeDossier();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dossierOpen, closeDossier]);

  if (!dossierOpen || !dossierGardenId) return null;
  const garden = gardenById[dossierGardenId];
  if (!garden) {
    if (!catalogLoaded) {
      return (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#181F26]/55 backdrop-blur-xs"
          onClick={closeDossier}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="加载八维图志"
            className="relative flex h-full w-full max-w-4xl flex-col bg-[#F6F2E9] shadow-2xl animate-ink-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#2E3A42]/14 bg-[#F6F2E9]/95 px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <span className="seal-stamp px-2 py-0.5 text-xs">八维图志</span>
                <span className="font-serif-sc text-base font-bold text-[#181F26]">
                  {catalogError ? '名录数据加载受阻' : '名录 108 园同步中…'}
                </span>
              </div>
              <button
                type="button"
                onClick={closeDossier}
                className="rounded-lg border border-[#2E3A42]/15 bg-[#FBF9F4] p-1.5 text-[#2E3A42] hover:bg-[#181F26] hover:text-white"
                aria-label="关闭图志抽屉"
                title="关闭图志抽屉"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-1 items-center justify-center p-8">
              <div className="xuan-card lattice-frame flex max-w-sm flex-col items-center gap-3 rounded-2xl p-8 text-center">
                {catalogError ? (
                  <>
                    <p className="font-serif-sc text-base font-bold text-[#A9382C]">
                      无法调阅名录园林八维图志
                    </p>
                    <p className="text-xs leading-5 text-[#6E787B]">
                      {catalogError}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        void ensureCatalogLoaded().catch(() => {});
                      }}
                      className="mt-1 rounded-lg bg-[#181F26] px-4 py-2 text-xs font-medium text-[#F6F2E9] transition-colors hover:bg-[#A9382C]"
                    >
                      重新加载
                    </button>
                  </>
                ) : (
                  <>
                    <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#A9382C]/20 border-t-[#A9382C]" />
                    <p className="font-serif-sc text-base font-bold text-[#181F26]">
                      正在调阅名录园林八维图志…
                    </p>
                    <p className="text-xs text-[#6E787B]">
                      正在从《苏州园林名录》档案库同步史料、匾额与空间营造数据。
                    </p>
                  </>
                )}
              </div>
            </div>
          </aside>
        </div>
      );
    }
    return null;
  }

  const favorited = isFavoriteGarden(garden.id);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#181F26]/55 backdrop-blur-xs"
      onClick={closeDossier}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`${garden.name} 八维图志`}
        className="museum-scroll relative flex h-full w-full max-w-4xl flex-col overflow-y-auto bg-[#F6F2E9] shadow-2xl animate-ink-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Drawer Top Bar */}
        <div className="sticky top-0 z-30 flex items-center justify-between border-b border-[#2E3A42]/14 bg-[#F6F2E9]/95 px-5 py-3.5 backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <span className="seal-stamp px-2 py-0.5 text-xs">八维图志</span>
            <span className="font-serif-sc text-base font-bold text-[#181F26]">
              {garden.name}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => toggleFavoriteGarden(garden.id)}
              aria-label={favorited ? `取消收藏${garden.name}` : `收藏${garden.name}`}
              aria-pressed={favorited}
              title={favorited ? '取消藏园' : '收入藏园'}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                favorited
                  ? 'border-[#A9382C] bg-[#A9382C]/10 text-[#A9382C]'
                  : 'border-[#2E3A42]/18 bg-[#FBF9F4] text-[#2E3A42] hover:border-[#A9382C]'
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${favorited ? 'fill-[#A9382C]' : ''}`} />
              {favorited ? '已藏' : '藏园'}
            </button>
            <button
              type="button"
              onClick={closeDossier}
              className="rounded-lg border border-[#2E3A42]/15 bg-[#FBF9F4] p-1.5 text-[#2E3A42] hover:bg-[#181F26] hover:text-white"
              aria-label="关闭图志抽屉"
              title="关闭图志抽屉"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6">
          <EncyclopediaDossier
            garden={garden}
            blueprint={blueprint}
            initialSection={dossierSection}
            onLaunchTour={() => openGardenInImmerse(garden.id, false)}
            onLaunchDeconstruct={() => openGardenInImmerse(garden.id, true)}
            onLaunchStudio={() => openGardenInStudio(garden.id)}
            onViewStructureIn3D={(structureName, openDeconstruct) =>
              openGardenInImmerse(
                garden.id,
                Boolean(openDeconstruct),
                structureName,
              )
            }
          />
        </div>
      </aside>
    </div>
  );
};
