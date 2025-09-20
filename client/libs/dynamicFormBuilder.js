// D:\WEB_PROJ\client\libs\dynamicFormBuilder.js

/*
 * Builds a dynamic DevExtreme dxForm configuration (items array)
 * based on a provided structure array.
 * @param {Array<object>} structure - An array of preference/config definition objects from Backend.
 *   Each object should contain:
 *     - code (string): Unique identifier for the preference/config (e.g., USER_PREF_LANGUAGE)
 *     - label (string): Display label for the form field (e.g., "ภาษาที่ต้องการ")
 *     - elementType (string): Type of form control ('text', 'number', 'date', 'boolean', 'select')
 *     - required (boolean): Whether the field is mandatory.
 *     - defaultValue (any): Default value for the field.
 *     - options (Array<object>): For 'select' type, an array of { value, label, status }.
 * @param {object} [options={}] - Options for the form builder.
 * @param {boolean} [options.readOnly=false] - If the form should be read-only.
 * @returns {Array<object>} An array of dxForm items ready to be used in dxForm.
 */
window.buildDynamicFormItems = (structure, options = {}) => {
  const { readOnly = false } = options;

  if (!Array.isArray(structure)) {
    console.error('buildDynamicFormItems: Structure must be an array.', structure);
    return [];
  }

  const formItems = structure.map(pref => {
    let editorOptions = { readOnly: readOnly }; // ตั้งค่า readOnly สำหรับ Editor ทุกตัว
    let itemEditorType = 'dxTextBox'; // Default editor type

    switch (pref.elementType) {
      case 'text':
        itemEditorType = 'dxTextBox';
        editorOptions = { ...editorOptions, placeholder: pref.label }; // ใช้ label เป็น placeholder
        break;
      case 'number':
        itemEditorType = 'dxNumberBox';
        editorOptions = { ...editorOptions, placeholder: pref.label };
        break;
      case 'date':
        itemEditorType = 'dxDateBox';
        editorOptions = { ...editorOptions, placeholder: pref.label, type: 'date' };
        break;
      case 'boolean':
        itemEditorType = 'dxSwitch'; // หรือ 'dxCheckBox'
        break;
      case 'select':
        itemEditorType = 'dxSelectBox';
        editorOptions = {
          ...editorOptions,
          items: pref.options, // ใช้ options ที่ Backend ส่งมา
          displayExpr: "label",
          valueExpr: "value",
          placeholder: "Select " + pref.label,
        };
        break;
      default:
        // ถ้าไม่รู้จัก elementType, ใช้ TextBox เป็น fallback และแจ้งเตือน
        itemEditorType = 'dxTextBox';
        editorOptions = { ...editorOptions, placeholder: `Unknown type (${pref.elementType})` };
        console.warn(`buildDynamicFormItems: Unknown preference elementType: "${pref.elementType}" for code "${pref.code}". Falling back to dxTextBox.`);
    }

    return {
      dataField: pref.code, // ใช้ pref.code เป็น Key สำหรับ form data (เช่น 'USER_PREF_LANGUAGE')
      label: { text: pref.label || pref.code }, // ใช้ pref.label เป็น Label ที่แสดง
      editorType: itemEditorType,
      editorOptions: editorOptions,
      // Validation Rules: บังคับกรอกถ้า pref.required เป็น true และ Form ไม่ใช่ readOnly
      validationRules: pref.required && !readOnly ? [{ type: "required", message: `${pref.label} is required` }] : [],
    };
  });

  return formItems;
};