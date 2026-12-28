import { editTodos, parseTodos } from '../core/todos.js';

const WIDGET_KEY = 'utility-widget';
const TODOS_KEY = 'todo-items';

export function createUtility(settings, scope) {
    const readTodos = () => parseTodos(settings.get_string(TODOS_KEY));
    const editTodo = (action, value) => {
        const current = readTodos();
        const next = editTodos(current, action, value);
        return next !== current && settings.set_string(TODOS_KEY, JSON.stringify(next));
    };
    const attach = emit => {
        const senseWidget = () => emit({ tag: 'utility', widget: settings.get_string(WIDGET_KEY) });
        const senseTodos = () => emit({ tag: 'todos', items: readTodos() });
        scope.connect(settings, `changed::${WIDGET_KEY}`, senseWidget);
        scope.connect(settings, `changed::${TODOS_KEY}`, senseTodos);
        senseWidget();
        senseTodos();
    };
    return {
        choose: widget => settings.set_string(WIDGET_KEY, widget),
        editTodo,
        attach,
    };
}
