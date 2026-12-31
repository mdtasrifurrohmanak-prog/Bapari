import React from 'react';
import { parsePolicyBlocks } from '../utils/footerSettings';

interface PolicyContentRendererProps {
  content: string;
  className?: string;
}

/**
 * Renders **bold** inline segments safely as React elements without HTML injection.
 */
function renderInlineBold(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-[#F5F0E6]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const PolicyContentRenderer: React.FC<PolicyContentRendererProps> = ({
  content,
  className = '',
}) => {
  const blocks = parsePolicyBlocks(content);

  if (blocks.length === 0) {
    return (
      <p className="text-sm text-[#B9B3A7]">
        এই পেজে এখনো কোনো তথ্য যোগ করা হয়নি।
      </p>
    );
  }

  return (
    <div className={`space-y-4 text-sm sm:text-[15px] text-[#283B32] leading-relaxed ${className}`}>
      {blocks.map((block, idx) => {
        if (block.type === 'h2') {
          return (
            <h2
              key={idx}
              className="text-lg sm:text-xl font-bold text-[#D6B36A] pt-2 first:pt-0 leading-snug"
            >
              {renderInlineBold(block.text)}
            </h2>
          );
        }
        if (block.type === 'h3') {
          return (
            <h3
              key={idx}
              className="text-base font-bold text-[#F5F0E6] pt-1 leading-snug"
            >
              {renderInlineBold(block.text)}
            </h3>
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={idx} className="space-y-1.5 list-disc pl-5 marker:text-[#D6B36A]">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="leading-relaxed">
                  {renderInlineBold(item)}
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p key={idx} className="leading-relaxed">
            {renderInlineBold(block.text)}
          </p>
        );
      })}
    </div>
  );
};
