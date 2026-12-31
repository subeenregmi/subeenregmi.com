import { useEffect, useRef } from "react";
import { cn } from "@/utils";

export interface HandwritingDrawing {
	w: number;
	h: number;
	size: number;
	pressure: boolean;
	strokes: number[][];
}

interface HandwritingProps {
	drawing: HandwritingDrawing;
	label: string;
	speed?: number;
	className?: string;
}

interface PenSample {
	x: number;
	y: number;
	pressure: number;
	time: number;
}

const VALUES_PER_SAMPLE = 4;
const START_DELAY_MS = 200;
const VISIBLE_RATIO_TO_START = 0.5;
const THINNEST_WIDTH_RATIO = 0.3;
const PRESSURE_WIDTH_RATIO = 0.9;
const PRESSURELESS_WIDTH_RATIO = 0.75;

function penSamples(stroke: number[]): PenSample[] {
	const samples: PenSample[] = [];
	for (let i = 0; i < stroke.length; i += VALUES_PER_SAMPLE) {
		samples.push({
			x: stroke[i],
			y: stroke[i + 1],
			pressure: stroke[i + 2],
			time: stroke[i + 3],
		});
	}
	return samples;
}

function midpoint(a: PenSample, b: PenSample) {
	return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function prefersReducedMotion() {
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function startHandwriting(
	ink: CanvasRenderingContext2D,
	drawing: HandwritingDrawing,
	speed: number,
): () => void {
	const canvas = ink.canvas;
	const strokes = drawing.strokes.map(penSamples);
	const duration = Math.max(
		...strokes.map((samples) => samples[samples.length - 1].time),
	);
	const nextSample = strokes.map(() => 0);
	const hasDrawnEnd = strokes.map(() => false);
	let elapsed = 0;
	let lastFrameTime = 0;
	let fittedWidth = 0;
	let frameRequest = 0;
	let startTimer = 0;

	const lineWidth = (pressure: number) =>
		drawing.pressure
			? drawing.size * (THINNEST_WIDTH_RATIO + PRESSURE_WIDTH_RATIO * pressure)
			: drawing.size * PRESSURELESS_WIDTH_RATIO;

	function drawSegment(samples: PenSample[], index: number) {
		const control = samples[index - 1];
		const start = index > 1 ? midpoint(samples[index - 2], control) : control;
		const end = midpoint(control, samples[index]);
		ink.lineWidth = lineWidth((control.pressure + samples[index].pressure) / 2);
		ink.beginPath();
		ink.moveTo(start.x, start.y);
		ink.quadraticCurveTo(control.x, control.y, end.x, end.y);
		ink.stroke();
	}

	function drawStrokeEnd(samples: PenSample[]) {
		const last = samples[samples.length - 1];
		if (samples.length === 1) {
			ink.beginPath();
			ink.arc(last.x, last.y, lineWidth(last.pressure) / 2, 0, 2 * Math.PI);
			ink.fill();
			return;
		}
		const start = midpoint(samples[samples.length - 2], last);
		ink.lineWidth = lineWidth(last.pressure);
		ink.beginPath();
		ink.moveTo(start.x, start.y);
		ink.lineTo(last.x, last.y);
		ink.stroke();
	}

	function resetProgress() {
		nextSample.fill(0);
		hasDrawnEnd.fill(false);
	}

	function drawUntil(time: number) {
		strokes.forEach((samples, stroke) => {
			let index = nextSample[stroke];
			while (index < samples.length && samples[index].time <= time) {
				if (index > 0) drawSegment(samples, index);
				index++;
			}
			nextSample[stroke] = index;
			if (index === samples.length && !hasDrawnEnd[stroke]) {
				drawStrokeEnd(samples);
				hasDrawnEnd[stroke] = true;
			}
		});
	}

	function resizeInk(width: number) {
		const pixelRatio = window.devicePixelRatio || 1;
		const scale = (width / drawing.w) * pixelRatio;
		canvas.width = Math.round(width * pixelRatio);
		canvas.height = Math.round(drawing.h * scale);
		ink.setTransform(scale, 0, 0, scale, 0, 0);
		const color = getComputedStyle(canvas).color;
		ink.strokeStyle = color;
		ink.fillStyle = color;
		ink.lineCap = "round";
		ink.lineJoin = "round";
	}

	function fitToWidth() {
		const width = canvas.clientWidth;
		if (!width || width === fittedWidth) return;
		fittedWidth = width;
		resizeInk(width);
		resetProgress();
		drawUntil(elapsed);
	}

	function drawFrame(now: number) {
		elapsed += Math.max(0, now - lastFrameTime) * speed;
		lastFrameTime = now;
		drawUntil(elapsed);
		frameRequest = elapsed < duration ? requestAnimationFrame(drawFrame) : 0;
	}

	function play() {
		if (prefersReducedMotion()) {
			elapsed = duration;
			drawUntil(elapsed);
			return;
		}
		lastFrameTime = performance.now();
		frameRequest = requestAnimationFrame(drawFrame);
	}

	fitToWidth();
	const resizeObserver = new ResizeObserver(fitToWidth);
	resizeObserver.observe(canvas);

	const visibilityObserver = new IntersectionObserver(
		([entry]) => {
			if (!entry.isIntersecting) return;
			visibilityObserver.disconnect();
			startTimer = window.setTimeout(play, START_DELAY_MS);
		},
		{ threshold: VISIBLE_RATIO_TO_START },
	);
	visibilityObserver.observe(canvas);

	return () => {
		cancelAnimationFrame(frameRequest);
		window.clearTimeout(startTimer);
		resizeObserver.disconnect();
		visibilityObserver.disconnect();
	};
}

export default function Handwriting({
	drawing,
	label,
	speed = 1,
	className,
}: HandwritingProps) {
	const inkRef = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		const ink = inkRef.current?.getContext("2d");
		if (!ink) return;
		return startHandwriting(ink, drawing, speed);
	}, [drawing, speed]);

	return (
		<span className={cn("relative block mx-auto", className)}>
			<canvas
				ref={inkRef}
				aria-hidden
				className="block w-full"
				style={{ aspectRatio: `${drawing.w} / ${drawing.h}` }}
			/>
			<span className="absolute inset-0 flex items-center justify-center whitespace-nowrap opacity-0">
				{label}
			</span>
		</span>
	);
}
