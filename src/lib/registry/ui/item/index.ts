import Root, { itemVariants, type ItemVariant, type ItemSize } from './item.svelte';
import Group from './item-group.svelte';
import Media, { itemMediaVariants, type ItemMediaVariant } from './item-media.svelte';
import Content from './item-content.svelte';
import Title from './item-title.svelte';
import Description from './item-description.svelte';
import Actions from './item-actions.svelte';
import Header from './item-header.svelte';
import Footer from './item-footer.svelte';

export {
	Root,
	Group,
	Media,
	Content,
	Title,
	Description,
	Actions,
	Header,
	Footer,
	//
	Root as Item,
	Group as ItemGroup,
	Media as ItemMedia,
	Content as ItemContent,
	Title as ItemTitle,
	Description as ItemDescription,
	Actions as ItemActions,
	Header as ItemHeader,
	Footer as ItemFooter,
	itemVariants,
	itemMediaVariants,
	type ItemVariant,
	type ItemSize,
	type ItemMediaVariant
};
