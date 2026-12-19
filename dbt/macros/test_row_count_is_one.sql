{% test dbt_utils_free_row_count_is_one(model) %}
select count(*) as n from {{ model }} having count(*) <> 1
{% endtest %}
