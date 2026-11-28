import { AfterViewInit, Directive, ElementRef, OnDestroy, inject } from '@angular/core';

@Directive({
  selector: '[appOverflowMarquee]',
  standalone: true,
})
export class OverflowMarqueeDirective implements AfterViewInit, OnDestroy {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private observer?: ResizeObserver;

  ngAfterViewInit(): void {
    const viewport = this.element.nativeElement;
    const text = viewport.querySelector<HTMLElement>('.widget-summary-text');
    if (!text || typeof ResizeObserver === 'undefined') return;

    const update = () => {
      const overflowing = text.getBoundingClientRect().width > viewport.clientWidth + 1;
      viewport.classList.toggle('is-overflowing', overflowing);
      if (overflowing) {
        const gap = 2 * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);
        const duration = Math.max(8, Math.round((text.getBoundingClientRect().width + gap) / 35));
        viewport.style.setProperty('--marquee-duration', `${duration}s`);
      } else {
        viewport.style.removeProperty('--marquee-duration');
      }
    };

    this.observer = new ResizeObserver(update);
    this.observer.observe(viewport);
    this.observer.observe(text);
    update();
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }
}
