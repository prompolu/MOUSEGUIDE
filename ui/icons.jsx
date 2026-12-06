// Every icon in the app: thin line icons (Lucide, 1.5 px stroke), under the names the screens already use.
// They take the same sx and fontSize as MUI icons; sx.fontSize sets their size in px.
// Most move a little when the button they sit in is hovered (after Animate UI's animated Lucide icons); the moves
// are keyframes in theme.jsx (ICON_MOVES), and stop under "reduce motion".
import React from 'react';
import { Box } from '@mui/material';
import {
  ArrowUp, CalendarDays, ChartColumn, Check, ChevronsUpDown, CircleAlert, CircleCheck, CirclePlay, CircleX, Clock, Code, Copy, Eye,
  EyeOff, Link, ListOrdered, Lock, LogOut, MapPin, Menu, MessageSquare, Monitor, MousePointerClick, PanelLeft, Paperclip, Plus, Puzzle,
  RefreshCw, Search, Settings, SquarePen, TriangleAlert, User, X,
} from 'lucide-react';

const SIZES = { small: 18, medium: 20, large: 26, inherit: '1em' };
const thin = (Glyph, move) => function ThinIcon({ sx, fontSize = 'medium', ...props }) {
  const { fontSize: px, ...rest } = sx ?? {};
  return <Box component={Glyph} size={typeof px === 'number' ? px : SIZES[fontSize] ?? 20} strokeWidth={1.5} aria-hidden="true" data-move={move} sx={{ flex: 'none', ...rest }} {...props} />;
};

export const AddIcon = thin(Plus, 'turn');
export const ArrowUpwardIcon = thin(ArrowUp, 'lift');
export const AttachFileIcon = thin(Paperclip, 'wiggle');
export const ChatIcon = thin(MessageSquare, 'pop');
export const CheckCircleIcon = thin(CircleCheck);
export const CheckIcon = thin(Check);
export const ChevronsIcon = thin(ChevronsUpDown);
export const CloseIcon = thin(X, 'turn');
export const CodeIcon = thin(Code, 'nudge');
export const CopyIcon = thin(Copy, 'nudge');
export const DesktopIcon = thin(Monitor, 'lift');
export const ErrorIcon = thin(CircleAlert);
export const EventIcon = thin(CalendarDays, 'wiggle');
export const ExtensionIcon = thin(Puzzle, 'wiggle');
export const HighlightOffIcon = thin(CircleX);
export const LinkIcon = thin(Link, 'wiggle');
export const ListIcon = thin(ListOrdered);
export const LockIcon = thin(Lock);
export const LogoutIcon = thin(LogOut, 'nudge');
export const MenuIcon = thin(Menu);
export const NewChatIcon = thin(SquarePen, 'wiggle');
export const PanelIcon = thin(PanelLeft);
export const PersonIcon = thin(User, 'pop');
export const PlaceIcon = thin(MapPin, 'lift');
export const PlayIcon = thin(CirclePlay, 'pop');
export const PointerIcon = thin(MousePointerClick, 'nudge');
export const RefreshIcon = thin(RefreshCw, 'spin');
export const ScheduleIcon = thin(Clock);
export const SearchIcon = thin(Search);
export const SettingsIcon = thin(Settings, 'spin');
export const UsageIcon = thin(ChartColumn, 'pop');
export const VisibilityIcon = thin(Eye);
export const VisibilityOffIcon = thin(EyeOff);
export const WarningIcon = thin(TriangleAlert);
