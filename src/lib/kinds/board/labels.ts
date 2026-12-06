import {
	defaultPlugins,
	type AlignName,
	type ColorName,
	type DrawSveltePlugin,
	type FillName,
	type FontName,
	type LookName,
	type SizeName,
	type VAlignName
} from '@klementine/svelte-draw';
import Image from 'phosphor-svelte/lib/Image';
import { pickPlugins } from './plugins.js';
import { m } from '#lib/paraglide/messages.js';

/*
 * The board's own words in the viewer's language. The engine brings a canvas and no controls,
 * so every word around it is this app's: the names of the board's controls (`boardLabels`) and
 * the names of the tools, which travel with their plugin (`boardPlugins`). Call both while
 * rendering (they read the current language).
 */

/**
 * What the board's controls say: the tool row, the style panel, the zoom and the right-click
 * menu. A style's choices are named by the engine's own lists, so a colour or a size the engine
 * adds later fails the type check here until it has a name, instead of showing without one.
 */
export type BoardLabels = {
	canvas: string;
	tools: string;
	/** The names of the tool row's groups, by group id; they name the caret that opens a group. */
	groups: Record<string, string>;
	undo: string;
	redo: string;
	style: string;
	color: string;
	colors: Record<ColorName, string>;
	fill: string;
	fills: Record<FillName, string>;
	size: string;
	sizes: Record<SizeName, string>;
	look: string;
	looks: Record<LookName, string>;
	font: string;
	fonts: Record<FontName, string>;
	align: string;
	aligns: Record<AlignName, string>;
	valign: string;
	valigns: Record<VAlignName, string>;
	opacity: string;
	zoom: string;
	zoomIn: string;
	zoomOut: string;
	zoomReset: string;
	zoomFit: string;
	/** The switches a shape kind offers in the right-click menu, by their id. */
	toggles: Record<string, string>;
	/** The menu a right-click (or a long press) on the canvas opens. */
	menu: {
		cut: string;
		copy: string;
		paste: string;
		duplicate: string;
		copyPicture: string;
		delete: string;
		selectAll: string;
		order: string;
		toFront: string;
		forward: string;
		backward: string;
		toBack: string;
		align: string;
		alignLeft: string;
		alignCenter: string;
		alignRight: string;
		alignTop: string;
		alignMiddle: string;
		alignBottom: string;
		distributeX: string;
		distributeY: string;
		flip: string;
		flipX: string;
		flipY: string;
		group: string;
		ungroup: string;
		lock: string;
		unlock: string;
		zoomToSelection: string;
		showGrid: string;
		snapGrid: string;
	};
};

/** The names of the board's controls, in the viewer's language. */
export function boardLabels(): BoardLabels {
	return {
		canvas: m.draw_canvas(),
		tools: m.draw_tools(),
		groups: {
			shape: m.draw_group_shape(),
			pen: m.draw_group_pen()
		},
		undo: m.draw_undo(),
		redo: m.draw_redo(),
		style: m.draw_style(),
		color: m.draw_color(),
		colors: {
			ink: m.draw_color_ink(),
			grey: m.draw_color_grey(),
			red: m.draw_color_red(),
			yellow: m.draw_color_yellow(),
			green: m.draw_color_green(),
			blue: m.draw_color_blue(),
			violet: m.draw_color_violet(),
			white: m.draw_color_white(),
			'light-red': m.draw_color_light_red(),
			'light-green': m.draw_color_light_green(),
			'light-blue': m.draw_color_light_blue(),
			'light-violet': m.draw_color_light_violet()
		},
		fill: m.draw_fill(),
		fills: {
			none: m.draw_fill_none(),
			tint: m.draw_fill_tint(),
			solid: m.draw_fill_solid(),
			pattern: m.draw_fill_pattern()
		},
		size: m.draw_size(),
		sizes: {
			s: m.draw_size_s(),
			m: m.draw_size_m(),
			l: m.draw_size_l(),
			xl: m.draw_size_xl()
		},
		look: m.draw_look(),
		looks: {
			sketch: m.draw_look_sketch(),
			precise: m.draw_look_precise(),
			dashed: m.draw_look_dashed(),
			dotted: m.draw_look_dotted()
		},
		font: m.draw_font(),
		fonts: {
			hand: m.draw_font_hand(),
			sans: m.draw_font_sans(),
			serif: m.draw_font_serif(),
			mono: m.draw_font_mono()
		},
		align: m.draw_align(),
		aligns: {
			start: m.draw_align_start(),
			middle: m.draw_align_middle(),
			end: m.draw_align_end()
		},
		valign: m.draw_valign(),
		valigns: {
			top: m.draw_valign_top(),
			middle: m.draw_valign_middle(),
			bottom: m.draw_valign_bottom()
		},
		opacity: m.draw_opacity(),
		zoom: m.draw_zoom(),
		zoomIn: m.draw_zoom_in(),
		zoomOut: m.draw_zoom_out(),
		zoomReset: m.draw_zoom_reset(),
		zoomFit: m.draw_zoom_fit(),
		toggles: {
			arrowStart: m.draw_toggle_arrow_start(),
			arrowEnd: m.draw_toggle_arrow_end(),
			elbow: m.draw_toggle_elbow()
		},
		menu: {
			cut: m.draw_menu_cut(),
			copy: m.draw_menu_copy(),
			paste: m.draw_menu_paste(),
			duplicate: m.draw_menu_duplicate(),
			copyPicture: m.draw_menu_copy_picture(),
			delete: m.draw_menu_delete(),
			selectAll: m.draw_menu_select_all(),
			order: m.draw_menu_order(),
			toFront: m.draw_menu_to_front(),
			forward: m.draw_menu_forward(),
			backward: m.draw_menu_backward(),
			toBack: m.draw_menu_to_back(),
			align: m.draw_menu_align(),
			alignLeft: m.draw_menu_align_left(),
			alignCenter: m.draw_menu_align_center(),
			alignRight: m.draw_menu_align_right(),
			alignTop: m.draw_menu_align_top(),
			alignMiddle: m.draw_menu_align_middle(),
			alignBottom: m.draw_menu_align_bottom(),
			distributeX: m.draw_menu_distribute_x(),
			distributeY: m.draw_menu_distribute_y(),
			flip: m.draw_menu_flip(),
			flipX: m.draw_menu_flip_x(),
			flipY: m.draw_menu_flip_y(),
			group: m.draw_menu_group(),
			ungroup: m.draw_menu_ungroup(),
			lock: m.draw_menu_lock(),
			unlock: m.draw_menu_unlock(),
			zoomToSelection: m.draw_menu_zoom_to_selection(),
			showGrid: m.draw_menu_show_grid(),
			snapGrid: m.draw_menu_snap_grid()
		}
	};
}

const TOOL_NAMES: Record<string, () => string> = {
	select: m.draw_tool_select,
	hand: m.draw_tool_hand,
	draw: m.draw_tool_draw,
	highlight: m.draw_tool_highlight,
	eraser: m.draw_tool_eraser,
	rectangle: m.draw_tool_rectangle,
	ellipse: m.draw_tool_ellipse,
	triangle: m.draw_tool_triangle,
	diamond: m.draw_tool_diamond,
	hexagon: m.draw_tool_hexagon,
	star: m.draw_tool_star,
	cloud: m.draw_tool_cloud,
	heart: m.draw_tool_heart,
	line: m.draw_tool_line,
	arrow: m.draw_tool_arrow,
	text: m.draw_tool_text,
	note: m.draw_tool_note,
	frame: m.draw_tool_frame
};

/**
 * The board's plugins: the kinds a board holds (plugins.ts) with their views, their
 * tools named in the viewer's language.
 */
export function boardPlugins(): DrawSveltePlugin[] {
	return pickPlugins(defaultPlugins).map((plugin) => ({
		...plugin,
		toolbar: plugin.toolbar?.map((item) => ({
			...item,
			// A tool this file does not know keeps the engine's own name.
			label: TOOL_NAMES[item.tool]?.() ?? item.label
		})),
		actions: plugin.actions?.map((action) =>
			action.id === 'image' ? { ...action, label: m.picture_add(), icon: Image } : action
		)
	}));
}
