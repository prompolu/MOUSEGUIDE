// Every icon in the app: thin line icons (Lucide, 1.5 px stroke), under the names the screens already use.
// They take the same sx and fontSize as MUI icons; sx.fontSize sets their size in px.
// Most move a little when the button they sit in is hovered (after Animate UI's animated Lucide icons); the moves
// are keyframes in theme.jsx (ICON_MOVES), and stop under "reduce motion".
import React from 'react';
import { Box } from '@mui/material';
import {
  CalendarDays, ChartColumn, Check, ChevronLeft, House, ChevronRight, ChevronsUpDown, Circle, CircleAlert, CircleCheck, CircleDot, CircleHelp, CirclePlay, CircleStop, CircleX,
  Clock, Code, Copy, Eye, EyeOff, FilePen, FileSearch, FileText, FolderOpen, Globe, Link, ListChecks, ListOrdered, Lock, LogOut, MapPin, Menu,
  MessageSquare, Monitor, MousePointerClick, PanelLeft, Paperclip, Plug, Plus, Puzzle, RefreshCw, Search, Send, Settings, ShieldCheck, Sparkles, SquarePen,
  SquareTerminal, ThumbsDown, ThumbsUp, TriangleAlert, Undo2, User, X,
} from 'lucide-react';

const SIZES = { small: 18, medium: 20, large: 26, inherit: '1em' };
const thin = (Glyph, move) => function ThinIcon({ sx, fontSize = 'medium', ...props }) {
  const { fontSize: px, ...rest } = sx ?? {};
  return <Box component={Glyph} size={typeof px === 'number' ? px : SIZES[fontSize] ?? 20} strokeWidth={1.5} aria-hidden="true" data-move={move} sx={{ flex: 'none', ...rest }} {...props} />;
};

export const AddIcon = thin(Plus, 'turn');
export const SendIcon = thin(Send, 'fly');
export const AttachFileIcon = thin(Paperclip, 'wiggle');
export const AskIcon = thin(CircleHelp);
export const ChevronLeftIcon = thin(ChevronLeft);
export const ChevronRightIcon = thin(ChevronRight);
export const ChatIcon = thin(MessageSquare, 'pop');
export const CheckCircleIcon = thin(CircleCheck);
export const CheckIcon = thin(Check);
export const ChevronsIcon = thin(ChevronsUpDown);
export const CloseIcon = thin(X, 'turn');
export const CodeIcon = thin(Code, 'nudge');
export const CopyIcon = thin(Copy, 'nudge');
export const DesktopIcon = thin(Monitor, 'lift');
export const ErrorIcon = thin(CircleAlert);
export const EditFileIcon = thin(FilePen);
export const EventIcon = thin(CalendarDays, 'wiggle');
export const ExtensionIcon = thin(Puzzle, 'wiggle');
export const FileIcon = thin(FileText);
export const FindIcon = thin(FileSearch);
export const FolderIcon = thin(FolderOpen, 'lift');
export const GlobeIcon = thin(Globe);
export const HighlightOffIcon = thin(CircleX);
export const LikeIcon = thin(ThumbsUp, 'lift');
export const DislikeIcon = thin(ThumbsDown, 'lift');
export const LinkIcon = thin(Link, 'wiggle');
export const ListIcon = thin(ListOrdered);
export const ChecklistIcon = thin(ListChecks);
export const LockIcon = thin(Lock);
export const HomeIcon = thin(House);
export const LogoutIcon = thin(LogOut, 'nudge');
export const MenuIcon = thin(Menu);
export const NewChatIcon = thin(SquarePen, 'wiggle');
export const PanelIcon = thin(PanelLeft);
export const PersonIcon = thin(User, 'pop');
export const PlaceIcon = thin(MapPin, 'lift');
export const PlayIcon = thin(CirclePlay, 'pop');
export const PlugIcon = thin(Plug, 'wiggle');
export const PointerIcon = thin(MousePointerClick, 'nudge');
export const RefreshIcon = thin(RefreshCw, 'spin');
export const ScheduleIcon = thin(Clock);
export const SearchIcon = thin(Search);
export const SettingsIcon = thin(Settings, 'spin');
export const ShieldIcon = thin(ShieldCheck);
export const SkillIcon = thin(Sparkles, 'pop');
export const StopIcon = thin(CircleStop, 'pop');
export const TerminalIcon = thin(SquareTerminal);
export const TodoIcon = thin(Circle);
export const TodoNowIcon = thin(CircleDot);
export const UndoIcon = thin(Undo2, 'turn');
export const UsageIcon = thin(ChartColumn, 'pop');
export const VisibilityIcon = thin(Eye);
export const VisibilityOffIcon = thin(EyeOff);
export const WarningIcon = thin(TriangleAlert);
