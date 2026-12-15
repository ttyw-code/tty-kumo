import React from 'react';
import {
  SquareX,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  Settings,
} from 'lucide-react';
import { useStore } from '@/renderer/src/store';

interface HeaderProps {
  onExit: () => void;
  onOpenConfig: () => void;
}

const Header: React.FC<HeaderProps> = ({ onExit, onOpenConfig }) => {
  const expanded = useStore((s) => s.expanded);
  const toggleExpanded = useStore((s) => s.toggleExpanded);
  const theme = useStore((s) => s.theme);
  const toggleTheme = useStore((s) => s.toggleTheme);

  return (
    <div className="drag-region flex items-center gap-2 p-2 border-b border-separator">
      <button
        aria-label={expanded ? '收起侧栏' : '展开侧栏'}
        aria-expanded={expanded}
        onClick={toggleExpanded}
        className="p-1 hover:bg-default-soft hover:rounded-full hover:cursor-pointer"
      >
        {expanded ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
      </button>
      <div className="flex-1 flex flex-col gap-1">
        <span className="text-sm font-bold">Pro AI components showcase</span>
        <span className="text-xs text-muted">Updated Just now</span>
      </div>
      <button
        aria-label="打开设置"
        onClick={onOpenConfig}
        className="p-1 hover:bg-default-soft hover:rounded-full hover:cursor-pointer"
      >
        <Settings size={18} />
      </button>
      <button
        aria-label={theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'}
        onClick={toggleTheme}
        className="p-1 hover:bg-default-soft hover:rounded-full hover:cursor-pointer"
      >
        {theme === 'dark' ? <Moon size={18} /> : <Sun size={18} />}
      </button>
      <button
        aria-label="退出应用"
        onClick={onExit}
        className="ml-auto p-1 hover:bg-default-soft hover:rounded-full hover:cursor-pointer"
      >
        <SquareX size={18} />
      </button>
    </div>
  );
};

export default Header;
