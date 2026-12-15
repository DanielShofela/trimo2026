// Fix: Implement the GradeEvolutionChart component to render grade data.
import React, { useState, useRef } from 'react';
import { Subject, Grade } from '../types';

export interface ChartPoint {
  grade: Grade;
  x: number;
  y: number;
  isPlanned: boolean;
}

export interface ChartSeries {
  subject: Subject;
  points: ChartPoint[];
}

interface GradeEvolutionChartProps {
  data: ChartSeries[];
  maxX: number;
  chartScale: 10 | 20;
  t: any;
}

const GradeEvolutionChart: React.FC<GradeEvolutionChartProps> = ({ data, maxX, chartScale, t }) => {
    const [tooltip, setTooltip] = useState<{
        visible: boolean;
        id: string;
        content: React.ReactNode;
        x: number;
        y: number;
        placeBelow: boolean;
    } | null>(null);

    const containerRef = useRef<HTMLDivElement>(null);
    const svgRef = useRef<SVGSVGElement>(null);

    // Chart dimensions
    const width = 500;
    const height = 300;
    const padding = { top: 20, right: 20, bottom: 50, left: 40 };

    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;
    
    // Scaling functions
    const effectiveMaxX = maxX > 1 ? maxX - 1 : 1;
    const xScale = (x: number) => padding.left + (x / effectiveMaxX) * chartWidth;
    const yScale = (y: number) => padding.top + chartHeight - (Math.max(0, Math.min(y, chartScale)) / chartScale) * chartHeight;

    const handleMouseLeave = () => {
        setTooltip(null);
    };

    const showPointTooltip = (
        targetEl: SVGCircleElement,
        pointId: string,
        subject: Subject,
        p: ChartPoint,
        toggleOnSame = false
    ) => {
        if (toggleOnSame && tooltip?.visible && tooltip.id === pointId) {
            setTooltip(null);
            return;
        }
        const container = containerRef.current;
        const svg = svgRef.current;
        if (!svg || !container) return;

        const rect = targetEl.getBoundingClientRect();
        const containerRect = container.getBoundingClientRect();
        const rawX = rect.left - containerRect.left + rect.width / 2;
        const rawY = rect.top - containerRect.top;

        // Clamp horizontally so the tooltip stays within the chart card even on 320px screens
        const safeMargin = Math.min(84, Math.floor(containerRect.width * 0.28));
        const clampedX = Math.min(
            Math.max(rawX, safeMargin),
            Math.max(safeMargin, containerRect.width - safeMargin)
        );
        const placeBelow = rawY < 72;

        const tooltipContent = (
            <>
                <div className="font-bold truncate" style={{ color: subject.color }}>{subject.name}</div>
                <div>
                  {p.isPlanned ?
                    <span>{t.planned}</span> :
                    <span>{t.gradeInputPlaceholder}: <strong>{p.grade.grade}/{p.grade.maxGrade}</strong></span>
                  }
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{new Date(p.grade.date).toLocaleDateString()}</div>
                {p.grade.comment && <div className="text-xs italic mt-1 text-slate-500 dark:text-slate-400 break-words">"{p.grade.comment}"</div>}
            </>
        );

        setTooltip({
            visible: true,
            id: pointId,
            content: tooltipContent,
            x: clampedX,
            y: placeBelow ? rawY + rect.height + 8 : rawY - 8,
            placeBelow,
        });
    };

    const xLabelStep = maxX > 10 ? Math.ceil(maxX / 8) : 1;

    return (
        <div
            ref={containerRef}
            className="relative select-none"
            onMouseLeave={handleMouseLeave}
            onClick={(e) => {
                if ((e.target as Element)?.tagName?.toLowerCase() !== 'circle') {
                    setTooltip(null);
                }
            }}
        >
            <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} className="w-full h-auto text-slate-500 dark:text-slate-400 overflow-visible">
                {/* Y-axis labels and grid lines */}
                {[...Array(chartScale + 1)].map((_, i) => {
                    const step = chartScale === 20 ? 2 : (chartScale === 10 ? 2 : 1);
                    if (i % step === 0) {
                        const y = yScale(i);
                        return (
                            <g key={`y-axis-${i}`}>
                                <line x1={padding.left} y1={y} x2={width - padding.right} y2={y} className="stroke-slate-200 dark:stroke-slate-700" />
                                <text x={padding.left - 8} y={y + 4} textAnchor="end" fontSize="10" className="fill-current">{i}</text>
                            </g>
                        );
                    }
                    return null;
                })}

                {/* X-axis labels */}
                {maxX > 0 && [...Array(maxX)].map((_, i) => {
                    if (i % xLabelStep !== 0 && i !== maxX - 1) return null;
                    const x = xScale(i);
                    return (
                        <text key={`x-axis-${i}`} x={x} y={height - padding.bottom + 15} textAnchor="middle" fontSize="10" className="fill-current">
                            {t.gradeNumberShort}{i + 1}
                        </text>
                    );
                })}

                {/* Data series (lines and points) */}
                {data.map(({ subject, points }) => {
                    const pathData = points
                        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(p.x)} ${yScale(p.y)}`)
                        .join(' ');
                    
                    return (
                        <g key={subject.id}>
                            <path d={pathData} fill="none" stroke={subject.color} strokeWidth="2" />
                            {points.map((p, i) => {
                                const pointId = `${subject.id}-${i}`;
                                return (
                                    <circle
                                        key={pointId}
                                        cx={xScale(p.x)}
                                        cy={yScale(p.y)}
                                        r="5.5"
                                        stroke={subject.color}
                                        strokeWidth="2"
                                        strokeDasharray={p.isPlanned ? "2 2" : "none"}
                                        fill={p.isPlanned ? 'white' : subject.color}
                                        className={p.isPlanned ? 'dark:fill-slate-800' : ''}
                                        style={{ cursor: 'pointer' }}
                                        onMouseEnter={(e) =>
                                            showPointTooltip(e.currentTarget, pointId, subject, p, false)
                                        }
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            showPointTooltip(e.currentTarget, pointId, subject, p, true);
                                        }}
                                    />
                                );
                            })}
                        </g>
                    );
                })}
            </svg>
            {/* Tooltip */}
            {tooltip && tooltip.visible && (
                <div
                    className="absolute p-2 text-xs sm:text-sm max-w-[190px] sm:max-w-[240px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md shadow-lg pointer-events-none z-10"
                    style={{
                        left: tooltip.x,
                        top: tooltip.y,
                        transform: tooltip.placeBelow ? 'translate(-50%, 0%)' : 'translate(-50%, -100%)',
                    }}
                >
                    {tooltip.content}
                </div>
            )}
        </div>
    );
};

export default GradeEvolutionChart;
