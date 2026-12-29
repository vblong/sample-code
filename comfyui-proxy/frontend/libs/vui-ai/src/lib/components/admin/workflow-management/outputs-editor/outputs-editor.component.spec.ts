import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ComfyGraph, WorkflowOutputDef } from '@vui/ui';
import { WorkflowOutputsEditorComponent } from './outputs-editor.component';

const graph: ComfyGraph = {
  sampler: { class_type: 'KSampler', inputs: {} },
  save_image: { class_type: 'SaveImage', inputs: {} },
  preview: { class_type: 'PreviewImage', inputs: {} },
};

describe('WorkflowOutputsEditorComponent', () => {
  let fixture: ComponentFixture<WorkflowOutputsEditorComponent>;
  let component: WorkflowOutputsEditorComponent;

  const render = (outputs: WorkflowOutputDef[]) => {
    fixture.componentRef.setInput('outputs', outputs);
    fixture.componentRef.setInput('graph', graph);
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [WorkflowOutputsEditorComponent],
      providers: [provideNoopAnimations()],
    });
    fixture = TestBed.createComponent(WorkflowOutputsEditorComponent);
    component = fixture.componentInstance;
  });

  it('adds, edits and removes outputs', () => {
    render([]);
    expect(fixture.nativeElement.textContent).toContain('No outputs yet');
    component.add();
    expect(component.outputs()).toEqual([
      { name: '', kind: 'image', node: '', role: 'extra' },
    ]);
    component.remove(0);
    expect(component.outputs()).toEqual([]);
  });

  it('detects the saving nodes of the graph', () => {
    render([]);
    component.detect();
    expect(component.outputs()).toEqual([
      { name: 'save_image', kind: 'image', node: 'save_image', role: 'final' },
    ]);
  });

  it('recognises nodes that are not in the graph', () => {
    render([{ name: 'image', kind: 'image', node: 'gone' }]);
    expect(component.hasNode('save_image')).toBe(true);
    expect(component.hasNode('gone')).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('is not in the graph');
  });
});
