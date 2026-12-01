import Root from './command.svelte';
import Input from './command-input.svelte';
import List from './command-list.svelte';
import Empty from './command-empty.svelte';
import Loading from './command-loading.svelte';
import Group from './command-group.svelte';
import GroupHeading from './command-group-heading.svelte';
import GroupItems from './command-group-items.svelte';
import Item, { commandItemClasses } from './command-item.svelte';
import LinkItem from './command-link-item.svelte';
import Separator from './command-separator.svelte';
import Shortcut from './command-shortcut.svelte';
import Dialog from './command-dialog.svelte';
import Footer from './command-footer.svelte';

export {
	Root,
	Input,
	List,
	Empty,
	Loading,
	Group,
	GroupHeading,
	GroupItems,
	Item,
	LinkItem,
	Separator,
	Shortcut,
	Dialog,
	Footer,
	//
	Root as Command,
	Input as CommandInput,
	List as CommandList,
	Empty as CommandEmpty,
	Loading as CommandLoading,
	Group as CommandGroup,
	GroupHeading as CommandGroupHeading,
	GroupItems as CommandGroupItems,
	Item as CommandItem,
	LinkItem as CommandLinkItem,
	Separator as CommandSeparator,
	Footer as CommandFooter,
	Shortcut as CommandShortcut,
	Dialog as CommandDialog,
	commandItemClasses
};
