import { Popover } from 'radix-ui';
import { useId, useState, type KeyboardEvent, type Ref } from 'react';

export type SelectOption = { value: string; label: string; disabled?: boolean };

type SelectProps = {
  'aria-label': string;
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  disabled?: boolean;
  className?: string;
  id?: string;
  'aria-describedby'?: string;
  ref?: Ref<HTMLButtonElement>;
};

function getInitialActiveIndex(options: SelectOption[], value: string) {
  const selectedIndex = options.findIndex(option => option.value === value);
  if (selectedIndex >= 0 && !options[selectedIndex].disabled) return selectedIndex;
  return options.findIndex(option => !option.disabled);
}

function getInitialActiveValue(options: SelectOption[], value: string) {
  const index = getInitialActiveIndex(options, value);
  return index >= 0 ? options[index].value : undefined;
}

function findEnabledIndex(options: SelectOption[], startIndex: number, direction: 1 | -1) {
  if (options.length === 0) return -1;
  for (let offset = 0; offset < options.length; offset += 1) {
    const candidateIndex = startIndex + offset * direction;
    const index = ((candidateIndex % options.length) + options.length) % options.length;
    if (!options[index].disabled) return index;
  }
  return -1;
}

export function Select({ 'aria-label': ariaLabel, value, onValueChange, options, disabled, className, id, 'aria-describedby': ariaDescribedBy, ref }: SelectProps) {
  const [open, setOpen] = useState(false);
  const [activeValue, setActiveValue] = useState(() => getInitialActiveValue(options, value));
  const activeOptionIndex = options.findIndex(option => option.value === activeValue && !option.disabled);
  const activeIndex = activeOptionIndex >= 0 ? activeOptionIndex : getInitialActiveIndex(options, value);
  const listboxId = useId();
  const activeOption = activeIndex >= 0 ? options[activeIndex] : undefined;
  const selectedOption = options.find(option => option.value === value);

  const chooseOption = (option: SelectOption) => {
    if (option.disabled) return;
    onValueChange(option.value);
    setOpen(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (options.length === 0) return;

    if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      setActiveValue(getInitialActiveValue(options, value));
      setOpen(true);
      return;
    }
    if (!open) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const nextIndex = event.key === 'Home'
        ? findEnabledIndex(options, 0, 1)
        : event.key === 'End'
          ? findEnabledIndex(options, options.length - 1, -1)
          : findEnabledIndex(options, activeIndex + (event.key === 'ArrowDown' ? 1 : -1), event.key === 'ArrowDown' ? 1 : -1);
      if (nextIndex >= 0) setActiveValue(options[nextIndex].value);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (activeOption) chooseOption(activeOption);
    }
  };

  return (
    <Popover.Root open={open} onOpenChange={nextOpen => {
      if (nextOpen) setActiveValue(getInitialActiveValue(options, value));
      setOpen(nextOpen);
    }}>
      <Popover.Trigger asChild>
        <button
          ref={ref}
          id={id}
          type="button"
          role="combobox"
          aria-label={ariaLabel}
          aria-describedby={ariaDescribedBy}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-activedescendant={open && activeOption ? `${listboxId}-${activeIndex}` : undefined}
          disabled={disabled}
          className={`pp-select-trigger${className ? ` ${className}` : ''}`}
          onKeyDown={handleKeyDown}
        >
          <span>{selectedOption?.label ?? value}</span>
          <span aria-hidden="true" className="pp-select-chevron">
          <svg viewBox="0 0 16 16" fill="none" focusable="false">
            <path d="m4 6 4 4 4-4" />
          </svg>
          </span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="pp-select-content"
          side="bottom"
          align="start"
          sideOffset={4}
          collisionPadding={8}
          onOpenAutoFocus={event => event.preventDefault()}
        >
          <div id={listboxId} className="pp-select-viewport" role="listbox" aria-label={ariaLabel}>
            {options.map((option, index) => (
              <div
                id={`${listboxId}-${index}`}
                className="pp-select-item"
                key={option.value}
                role="option"
                aria-selected={option.value === value}
                aria-disabled={option.disabled || undefined}
                data-active={index === activeIndex || undefined}
                data-disabled={option.disabled || undefined}
                onPointerMove={() => { if (!option.disabled) setActiveValue(option.value); }}
                onClick={() => chooseOption(option)}
              >
                <span>{option.label}</span>
                {option.value === value && <span aria-hidden="true" className="pp-select-indicator">✓</span>}
              </div>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
