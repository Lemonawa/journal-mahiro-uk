import { Icon, type IconProps, type IconComponent } from './Icon';
import type { GlyphName } from './glyphs';

export { Icon };
export type { IconProps, IconComponent, GlyphName };

/** A glyph as a component of its own, so a page can pass it around (a nav
 *  item's icon, a settings row's) the way it passes any component. */
function glyph(name: GlyphName, displayName: string): IconComponent {
    const Glyph: IconComponent = props => <Icon name={name} {...props} />;
    Glyph.displayName = displayName;
    return Glyph;
}

// Places
export const House = glyph('home', 'House');
export const Log = glyph('log', 'Log');
export const Labs = glyph('labs', 'Labs');
export const Account = glyph('account', 'Account');
export const Shield = glyph('shield', 'Shield');
export const General = glyph('general', 'General');

// Actions
export const Plus = glyph('plus', 'Plus');
export const Minus = glyph('minus', 'Minus');
export const Expand = glyph('expand', 'Expand');
export const Close = glyph('close', 'Close');
export const Check = glyph('check', 'Check');
export const Trash = glyph('trash', 'Trash');
export const Copy = glyph('copy', 'Copy');
export const Save = glyph('save', 'Save');
export const Retry = glyph('retry', 'Retry');
export const Download = glyph('download', 'Download');
export const Logout = glyph('logout', 'Logout');
export const Share = glyph('share', 'Share');
export const Link = glyph('link', 'Link');
export const External = glyph('external', 'External');
export const ArrowUpRight = glyph('arrow-up-right', 'ArrowUpRight');
export const ArrowLeft = glyph('arrow-left', 'ArrowLeft');
export const ArrowRight = glyph('arrow-right', 'ArrowRight');
export const ChevronRight = glyph('chevron-right', 'ChevronRight');
export const ChevronLeft = glyph('chevron-left', 'ChevronLeft');
export const ChevronDown = glyph('chevron-down', 'ChevronDown');
export const Search = glyph('search', 'Search');
export const Heart = glyph('heart', 'Heart');
export const Lollipop = glyph('lollipop', 'Lollipop');
export const Cake = glyph('cake', 'Cake');
export const Select = glyph('select', 'Select');
export const Merge = glyph('merge', 'Merge');
export const ImagePlus = glyph('image-plus', 'ImagePlus');
export const ShareUp = glyph('share-up', 'ShareUp');
export const AddSquare = glyph('add-square', 'AddSquare');
export const MoreV = glyph('more-v', 'MoreV');

// State
export const Alert = glyph('alert', 'Alert');
export const Warning = glyph('warning', 'Warning');
export const Info = glyph('info', 'Info');
export const CheckCircle = glyph('check-circle', 'CheckCircle');
export const Off = glyph('off', 'Off');
/** Waiting. Spins only with `animate-spin`, and calmly (motion.css). */

// Things
export const Lock = glyph('lock', 'Lock');
export const Eye = glyph('eye', 'Eye');
export const Password = glyph('password', 'Password');
export const Codes = glyph('codes', 'Codes');
export const Monitor = glyph('monitor', 'Monitor');
export const Phone = glyph('phone', 'Phone');
export const Devices = glyph('devices', 'Devices');
export const Database = glyph('database', 'Database');
export const Server = glyph('server', 'Server');
export const Cloud = glyph('cloud', 'Cloud');
export const CloudOff = glyph('cloud-off', 'CloudOff');
export const Users = glyph('users', 'Users');
export const Calendar = glyph('calendar', 'Calendar');
export const Clock = glyph('clock', 'Clock');
export const Pin = glyph('pin', 'Pin');

// Calibration methods
export const Gauge = glyph('gauge', 'Gauge');
export const Radar = glyph('radar', 'Radar');
export const Wind = glyph('wind', 'Wind');
export const Dice = glyph('dice', 'Dice');
export const Rewind = glyph('rewind', 'Rewind');
export const FastForward = glyph('fast-forward', 'FastForward');

// This app
export const Clover = glyph('clover', 'Clover');
