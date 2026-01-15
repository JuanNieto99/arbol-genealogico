import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { GenealogyComponent } from './components/genealogy/genealogy.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, GenealogyComponent],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  protected title = 'arbol-genealogico';
}
