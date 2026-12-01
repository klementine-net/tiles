import Root, { avatarVariants } from './avatar.svelte';
import Image from './avatar-image.svelte';
import Fallback from './avatar-fallback.svelte';
import Button, { avatarButtonVariants } from './avatar-button.svelte';
import Group from './avatar-group.svelte';
import GroupCount from './avatar-group-count.svelte';
import { avatarSizeVariants, type AvatarSize } from './variants.js';
import {
	AVATAR_TINTS,
	PERSON_HUES,
	avatarInitials,
	avatarTint,
	type AvatarVariant,
	type PersonHue
} from './tint.js';

export {
	Root,
	Image,
	Fallback,
	Button,
	Group,
	GroupCount,
	//
	Root as Avatar,
	Image as AvatarImage,
	Fallback as AvatarFallback,
	Button as AvatarButton,
	Group as AvatarGroup,
	GroupCount as AvatarGroupCount,
	avatarVariants,
	avatarSizeVariants,
	avatarButtonVariants,
	avatarTint,
	avatarInitials,
	AVATAR_TINTS,
	PERSON_HUES,
	type AvatarSize,
	type AvatarVariant,
	type PersonHue
};
