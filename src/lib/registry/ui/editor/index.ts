import Root from './editor.svelte';
import Content, { editorProse } from './editor-content.svelte';
import Toolbar, { editorToolbarVariants, type EditorToolbarVariant } from './editor-toolbar.svelte';
import ToolbarGroup from './editor-toolbar-group.svelte';
import ToolbarToggle from './editor-toolbar-toggle.svelte';
import ToolbarMenu from './editor-toolbar-menu.svelte';
import ToolbarMenuTrigger from './editor-toolbar-menu-trigger.svelte';
import ToolbarMenuContent from './editor-toolbar-menu-content.svelte';
import ToolbarMenuItem from './editor-toolbar-menu-item.svelte';
import ToolbarLinkInput from './editor-toolbar-link-input.svelte';
import ToolbarClose from './editor-toolbar-close.svelte';
import BlockMenu from './editor-block-menu.svelte';
import BlockMenuItem from './editor-block-menu-item.svelte';
import { ToolbarSeparator } from '#lib/registry/ui/toolbar/index.js';
import { CommandEmpty, CommandShortcut, CommandGroup, CommandGroupHeading, CommandGroupItems } from '#lib/registry/ui/command/index.js';
import { editorText, editorEmpty, emptyDoc, type EditorDoc } from './text.js';
import { editorExtensions } from './extensions.js';
import { linkHref, type EditorBlock, type EditorTextBlock, type EditorFormat } from './blocks.js';

export {
	Root,
	Content,
	Toolbar,
	ToolbarGroup,
	ToolbarToggle,
	ToolbarMenu,
	ToolbarMenuTrigger,
	ToolbarMenuContent,
	ToolbarMenuItem,
	ToolbarLinkInput,
	ToolbarClose,
	BlockMenu,
	BlockMenuItem,
	//
	Root as Editor,
	Content as EditorContent,
	Toolbar as EditorToolbar,
	ToolbarGroup as EditorToolbarGroup,
	ToolbarToggle as EditorToolbarToggle,
	ToolbarMenu as EditorToolbarMenu,
	ToolbarMenuTrigger as EditorToolbarMenuTrigger,
	ToolbarMenuContent as EditorToolbarMenuContent,
	ToolbarMenuItem as EditorToolbarMenuItem,
	ToolbarLinkInput as EditorToolbarLinkInput,
	ToolbarClose as EditorToolbarClose,
	ToolbarSeparator as EditorToolbarSeparator,
	BlockMenu as EditorBlockMenu,
	BlockMenuItem as EditorBlockMenuItem,
	CommandEmpty as EditorBlockMenuEmpty,
	CommandShortcut as EditorBlockMenuShortcut,
	CommandGroup as EditorBlockMenuGroup,
	CommandGroupHeading as EditorBlockMenuGroupHeading,
	CommandGroupItems as EditorBlockMenuGroupItems,
	editorText,
	editorEmpty,
	emptyDoc,
	editorExtensions,
	editorProse,
	editorToolbarVariants,
	linkHref,
	type EditorDoc,
	type EditorBlock,
	type EditorTextBlock,
	type EditorFormat,
	type EditorToolbarVariant
};
