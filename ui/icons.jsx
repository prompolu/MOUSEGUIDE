// Every icon in the app: thin line icons (Lucide, 1.5 px stroke), under the names the screens already use.
// They take the same sx and fontSize as MUI icons; sx.fontSize sets their size in px.
import React from 'react';
import { Box } from '@mui/material';
import {
  ArrowUp, CalendarDays, Check, CircleAlert, CircleCheck, CirclePlay, CircleX, Clock, Code, Copy, Eye, EyeOff, Link, ListOrdered,
  Lock, MapPin, Menu, MessageSquare, Monitor, MousePointerClick, Paperclip, Plus, Puzzle, RefreshCw, Search, Settings, SquarePen,
  TriangleAlert, User, X,
} from 'lucide-react';

const SIZES = { small: 18, medium: 20, large: 26, inherit: '1em' };
const thin = (Glyph) => function ThinIcon({ sx, fontSize = 'medium', ...props }) {
  const { fontSize: px, ...rest } = sx ?? {};
  return <Box component={Glyph} size={typeof px === 'number' ? px : SIZES[fontSize] ?? 20} strokeWidth={1.5} aria-hidden="true" sx={{ flex: 'none', ...rest }} {...props} />;
};

export const AddIcon = thin(Plus);
export const ArrowUpwardIcon = thin(ArrowUp);
export const AttachFileIcon = thin(Paperclip);
export const ChatIcon = thin(MessageSquare);
export const CheckCircleIcon = thin(CircleCheck);
export const CheckIcon = thin(Check);
export const CloseIcon = thin(X);
export const CodeIcon = thin(Code);
export const CopyIcon = thin(Copy);
export const DesktopIcon = thin(Monitor);
export const ErrorIcon = thin(CircleAlert);
export const EventIcon = thin(CalendarDays);
export const ExtensionIcon = thin(Puzzle);
export const HighlightOffIcon = thin(CircleX);
export const LinkIcon = thin(Link);
export const ListIcon = thin(ListOrdered);
export const LockIcon = thin(Lock);
export const MenuIcon = thin(Menu);
export const NewChatIcon = thin(SquarePen);
export const PersonIcon = thin(User);
export const PlaceIcon = thin(MapPin);
export const PlayIcon = thin(CirclePlay);
export const PointerIcon = thin(MousePointerClick);
export const RefreshIcon = thin(RefreshCw);
export const ScheduleIcon = thin(Clock);
export const SearchIcon = thin(Search);
export const SettingsIcon = thin(Settings);
export const VisibilityIcon = thin(Eye);
export const VisibilityOffIcon = thin(EyeOff);
export const WarningIcon = thin(TriangleAlert);
